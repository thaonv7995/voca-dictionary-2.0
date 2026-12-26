package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Flux;

import site.thaonv.voca.ai.AiConfigResolver.LlmConfig;
import site.thaonv.voca.common.ApiException;

import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;

/** Calls any OpenAI-compatible chat-completions endpoint. Provider-agnostic response parsing (ported from @voca/core). */
@Component
public class LlmClient {
    private static final Logger log = LoggerFactory.getLogger(LlmClient.class);
    static final Duration DEFAULT_TIMEOUT = Duration.ofSeconds(60);

    private final WebClient webClient;
    private final ObjectMapper mapper;

    public LlmClient(ObjectMapper mapper) {
        this.mapper = mapper;
        this.webClient = AiHttp.client(16 * 1024 * 1024);
    }

    /** Streams delta text pieces from the provider (SSE). */
    public Flux<String> streamDeltas(LlmConfig cfg, List<Map<String, Object>> messages) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", cfg.model());
        body.put("messages", messages);
        body.put("stream", true);
        return webClient.post()
                .uri(cfg.baseUrl() + "/chat/completions")
                .header("Authorization", "Bearer " + cfg.apiKey())
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .bodyValue(body)
                .retrieve()
                .bodyToFlux(String.class)
                .filter(s -> s != null && !s.isBlank() && !s.trim().equals("[DONE]"))
                .map(this::extractDeltaChunk)
                .filter(s -> !s.isEmpty());
    }

    /** Keep interactive requests below the extension's 75-second card creation deadline. */
    public String complete(LlmConfig cfg, List<Map<String, Object>> messages) {
        return complete(cfg, messages, DEFAULT_TIMEOUT);
    }

    String complete(LlmConfig cfg, List<Map<String, Object>> messages, Duration timeout) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", cfg.model());
        body.put("messages", messages);
        body.put("stream", false);
        long started = System.nanoTime();
        try {
            JsonNode response = webClient.post()
                    .uri(cfg.baseUrl() + "/chat/completions")
                    .header("Authorization", "Bearer " + cfg.apiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .bodyValue(body)
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(timeout);
            log.info("LLM completion ok elapsedMs={}", Duration.ofNanos(System.nanoTime() - started).toMillis());
            return extractResponseText(response);
        } catch (RuntimeException ex) {
            if (Thread.currentThread().isInterrupted()) throw ex;
            var cause = NestedExceptionUtils.getMostSpecificCause(ex);
            int status = ex instanceof WebClientResponseException http ? http.getStatusCode().value() : 0;
            var failure = completionFailure(ex, cause, status);
            // Provider URLs, exception messages and response bodies may contain private data.
            log.warn("LLM completion failed code={} upstreamStatus={} elapsedMs={} timeoutMs={} exception={} cause={}",
                    failure.getCode(), status, Duration.ofNanos(System.nanoTime() - started).toMillis(),
                    timeout.toMillis(), ex.getClass().getSimpleName(), cause.getClass().getSimpleName());
            throw failure;
        }
    }

    /** A rejected request (e.g. bad credentials or rate limit) should stop further page submissions. */
    static final class ProviderRejection extends ApiException {
        ProviderRejection(String message) {
            super(HttpStatus.BAD_GATEWAY, "LLM_UPSTREAM_ERROR", message);
        }
    }

    private static ApiException completionFailure(RuntimeException ex, Throwable cause, int status) {
        // Reactor wraps an expired block(Duration) in IllegalStateException with a TimeoutException cause.
        if (cause instanceof TimeoutException || cause instanceof SocketTimeoutException
                || cause instanceof io.netty.handler.timeout.TimeoutException || status == 408 || status == 504) {
            return new ApiException(HttpStatus.GATEWAY_TIMEOUT, "LLM_TIMEOUT",
                    "Đã hết thời gian chờ AI phản hồi. Hãy thử lại hoặc chọn mô hình nhanh hơn.");
        }
        String message = switch (status) {
            case 401, 403 -> "Nhà cung cấp AI từ chối xác thực (HTTP " + status + "). Hãy kiểm tra API key và quyền dùng mô hình.";
            case 429 -> "Nhà cung cấp AI đã giới hạn yêu cầu (HTTP 429). Hãy kiểm tra hạn mức hoặc thử lại sau.";
            default -> {
                if (status >= 400) yield "Nhà cung cấp AI trả về lỗi HTTP " + status + ". Hãy kiểm tra cấu hình AI hoặc thử lại sau.";
                if (ex instanceof WebClientRequestException) yield "Không kết nối được với máy chủ AI. Hãy kiểm tra địa chỉ máy chủ và kết nối mạng.";
                yield "Không nhận được phản hồi hợp lệ từ AI. Hãy thử lại hoặc kiểm tra cấu hình AI.";
            }
        };
        if (status == 401 || status == 403 || status == 404 || status == 429) return new ProviderRejection(message);
        return new ApiException(HttpStatus.BAD_GATEWAY, "LLM_UPSTREAM_ERROR", message);
    }

    /** Streams the provider's raw SSE JSON chunks unchanged (for the v1-compatible /api/chat/completions proxy). */
    public Flux<String> streamRawChunks(LlmConfig cfg, List<Map<String, Object>> messages) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", cfg.model());
        body.put("messages", messages);
        body.put("stream", true);
        return webClient.post()
                .uri(cfg.baseUrl() + "/chat/completions")
                .header("Authorization", "Bearer " + cfg.apiKey())
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .bodyValue(body)
                .retrieve()
                .bodyToFlux(String.class)
                .filter(s -> s != null && !s.isBlank());
    }

    private String extractDeltaChunk(String chunk) {
        try {
            return extractDelta(mapper.readTree(chunk));
        } catch (Exception e) {
            return "";
        }
    }

    static String extractDelta(JsonNode chunk) {
        if (chunk == null) {
            return "";
        }
        JsonNode choices = chunk.get("choices");
        if (choices != null && choices.isArray() && !choices.isEmpty()) {
            JsonNode delta = choices.get(0).get("delta");
            if (delta != null && delta.hasNonNull("content")) {
                return delta.get("content").asText();
            }
            JsonNode message = choices.get(0).get("message");
            if (message != null && message.hasNonNull("content")) {
                return message.get("content").asText();
            }
        }
        if (chunk.hasNonNull("output_text")) return chunk.get("output_text").asText();
        if (chunk.hasNonNull("text")) return chunk.get("text").asText();
        if (chunk.hasNonNull("response")) return chunk.get("response").asText();
        return "";
    }

    static String extractResponseText(JsonNode data) {
        if (data == null) {
            return "";
        }
        if (data.hasNonNull("output_text")) return data.get("output_text").asText();
        JsonNode choices = data.get("choices");
        if (choices != null && choices.isArray() && !choices.isEmpty()) {
            JsonNode content = choices.get(0).path("message").path("content");
            if (content.isTextual()) return content.asText();
        }
        if (data.hasNonNull("text")) return data.get("text").asText();
        if (data.hasNonNull("response")) return data.get("response").asText();
        JsonNode messageContent = data.path("message").path("content");
        if (messageContent.isTextual()) return messageContent.asText();
        return "";
    }
}

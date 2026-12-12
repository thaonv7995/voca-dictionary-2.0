package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import site.thaonv.voca.ai.AiConfigResolver.LlmConfig;
import site.thaonv.voca.common.ApiException;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(OutputCaptureExtension.class)
class LlmClientTest {
    private final LlmClient client = new LlmClient(new ObjectMapper());
    private final List<Map<String, Object>> messages = List.of(Map.of("role", "user", "content", "private-prompt"));
    private final CountDownLatch release = new CountDownLatch(1);
    private HttpServer server;

    private LlmConfig provider(int status, String response) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/chat/completions", exchange -> {
            try (exchange) {
                exchange.getRequestBody().readAllBytes();
                if (response == null) {
                    try {
                        release.await();
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                    }
                    return;
                }
                byte[] data = response.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, data.length);
                exchange.getResponseBody().write(data);
            }
        });
        server.start();
        return new LlmConfig("http://127.0.0.1:" + server.getAddress().getPort(), "private-key", "demo");
    }

    @AfterEach
    void stop() {
        release.countDown();
        if (server != null) server.stop(0);
    }

    @Test
    void parsesAValidCompletion() throws IOException {
        var config = provider(200, "{\"choices\":[{\"message\":{\"content\":\"ok\"}}]}");
        assertThat(client.complete(config, messages)).isEqualTo("ok");
    }

    @Test
    void classifiesReactorBlockingTimeoutAndLogsOnlyDiagnostics(CapturedOutput output) throws IOException {
        var config = provider(200, null);
        var error = assertThrows(ApiException.class, () -> client.complete(config, messages, Duration.ofMillis(200)));
        assertThat(error.getCode()).isEqualTo("LLM_TIMEOUT");
        assertThat(error.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
        assertThat(error.getMessage()).contains("hết thời gian").doesNotContain("IllegalStateException");
        assertThat(output.getOut()).contains("cause=TimeoutException", "timeoutMs=200")
                .doesNotContain("private-key", "private-prompt");
    }

    @Test
    void unrelatedIllegalStateIsNotATimeout(CapturedOutput output) {
        var config = mock(LlmConfig.class);
        when(config.baseUrl()).thenThrow(new IllegalStateException("private-detail"));
        var error = assertThrows(ApiException.class, () -> client.complete(config, messages));
        assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(error.getCode()).isEqualTo("LLM_UPSTREAM_ERROR");
        assertThat(error.getMessage()).doesNotContain("IllegalStateException", "private-detail");
        assertThat(output.getAll()).doesNotContain("private-detail");
    }

    @ParameterizedTest
    @CsvSource({"401,502,LLM_UPSTREAM_ERROR", "403,502,LLM_UPSTREAM_ERROR", "429,502,LLM_UPSTREAM_ERROR",
            "408,504,LLM_TIMEOUT", "504,504,LLM_TIMEOUT", "500,502,LLM_UPSTREAM_ERROR"})
    void mapsProviderErrorsWithoutLeakingResponse(int upstream, int status, String code, CapturedOutput output) throws IOException {
        var config = provider(upstream, "{\"error\":\"private-response\"}");
        var error = assertThrows(ApiException.class, () -> client.complete(config, messages));
        assertThat(error.getStatus().value()).isEqualTo(status);
        assertThat(error.getCode()).isEqualTo(code);
        assertThat(error instanceof LlmClient.ProviderRejection).isEqualTo(upstream == 401 || upstream == 403 || upstream == 429);
        assertThat(error.getMessage()).doesNotContain("private-response");
        assertThat(output.getAll()).contains("upstreamStatus=" + upstream)
                .doesNotContain("private-response", "private-key", "private-prompt");
    }
}

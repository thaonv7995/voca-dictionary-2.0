package site.thaonv.voca.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.user.UserPrincipal;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/reading")
public class PageAnalysisController {
    private static final long PAGE_TIMEOUT_MS = 15 * 60 * 1_000L;
    private static final Duration HEARTBEAT_INTERVAL = Duration.ofSeconds(15);
    private final PageAnalysisService analysis;
    private final Duration batchTimeout;
    private final int concurrency;

    public PageAnalysisController(PageAnalysisService analysis,
                                  @Value("${app.llm.page-batch-timeout}") Duration batchTimeout,
                                  @Value("${app.llm.page-concurrency}") int concurrency) {
        if (!batchTimeout.isPositive() || batchTimeout.compareTo(Duration.ofMillis(PAGE_TIMEOUT_MS)) >= 0) {
            throw new IllegalArgumentException("app.llm.page-batch-timeout must be positive and below 15 minutes");
        }
        if (concurrency < 1 || concurrency > 3) {
            throw new IllegalArgumentException("app.llm.page-concurrency must be between 1 and 3");
        }
        this.concurrency = concurrency;
        this.analysis = analysis;
        this.batchTimeout = batchTimeout;
    }

    public record AnalyzeRequest(List<PageAnalysisService.Block> blocks) {}
    public record PageRequest(String snapshotId, String html) {}
    private record ResultSegment(int id, int start, String text, List<PageAnalysisService.Term> terms) {}

    @PostMapping("/analyze")
    public PageAnalysisService.Result analyze(@RequestBody AnalyzeRequest request,
                                               @AuthenticationPrincipal UserPrincipal principal) {
        return analysis.analyze(principal.id(), request.blocks());
    }

    @PostMapping(value = "/analyze-page", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> analyzePage(@RequestBody PageRequest request,
                                                  @AuthenticationPrincipal UserPrincipal principal) {
        var context = analysis.context(principal.id());
        var batches = ReadingPage.batches(request.snapshotId(), request.html());
        SseEmitter emitter = new SseEmitter(PAGE_TIMEOUT_MS);
        Thread task = Thread.ofVirtual().unstarted(() -> streamPage(emitter, context, batches));
        emitter.onCompletion(task::interrupt);
        emitter.onTimeout(task::interrupt);
        emitter.onError(error -> task.interrupt());
        task.start();
        return ResponseEntity.ok().header("X-Accel-Buffering", "no").header("Cache-Control", "no-store").body(emitter);
    }

    private void streamPage(SseEmitter emitter, PageAnalysisService.Context context, List<List<ReadingPage.Segment>> batches) {
        var executor = Executors.newVirtualThreadPerTaskExecutor();
        var completed = new ExecutorCompletionService<List<ResultSegment>>(executor);
        int total = batches.size();
        int submitted = 0;
        int finished = 0;
        int succeeded = 0;
        var review = new ReadingPage.CoverageReview();
        ApiException failure = null;
        try {
            send(emitter, "progress", Map.of("done", 0, "total", total));
            // Only the coordinator writes SSE. A slow first batch must not block later results.
            while (finished < total) {
                if (Thread.currentThread().isInterrupted()) return;
                while (submitted < total && submitted - finished < concurrency
                        && !(failure instanceof LlmClient.ProviderRejection)) {
                    var batch = batches.get(submitted++);
                    completed.submit(() -> analyzeBatch(context, batch));
                }
                if (submitted == finished) break;

                var future = completed.poll(HEARTBEAT_INTERVAL.toSeconds(), TimeUnit.SECONDS);
                if (future == null) {
                    emitter.send(SseEmitter.event().comment("keep-alive"));
                    continue;
                }
                finished++;
                try {
                    var blocks = future.get();
                    succeeded++;
                    if (failure == null && finished <= batches.size() && batches.size() < ReadingPage.MAX_BATCHES) {
                        for (var block : blocks) review.collect(block.id(), block.start(), block.text(), block.terms());
                        if (finished == batches.size()) {
                            var gaps = review.batch();
                            if (!gaps.isEmpty() && !Thread.currentThread().isInterrupted()) {
                                total++;
                                submitted++;
                                completed.submit(() -> analyzeBatch(context, gaps));
                            }
                        }
                    }
                    send(emitter, "batch", Map.of("done", finished, "total", total,
                            "failed", finished - succeeded, "blocks", blocks));
                } catch (ExecutionException error) {
                    // Keep in-flight results even if the provider rejects new requests.
                    if (!(failure instanceof LlmClient.ProviderRejection)) {
                        failure = error.getCause() instanceof ApiException api ? api : analysisFailure();
                    }
                    send(emitter, "progress", Map.of("done", finished, "total", total, "failed", finished - succeeded));
                }
            }
            if (succeeded == 0 && failure != null) {
                send(emitter, "failure", Map.of("code", failure.getCode(), "message", failure.getMessage()));
            } else {
                send(emitter, "done", Map.of("total", total, "failed", total - succeeded,
                        "message", failure == null ? "" : failure.getMessage()));
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (IOException | IllegalStateException disconnected) {
            // The tab disconnected or the servlet timed out.
        } finally {
            executor.shutdownNow();
            emitter.complete();
        }
    }

    private List<ResultSegment> analyzeBatch(PageAnalysisService.Context context, List<ReadingPage.Segment> batch) {
        var indexed = batch.stream().collect(Collectors.toMap(segment -> segment.block().id(), Function.identity()));
        var blocks = batch.stream().map(ReadingPage.Segment::block).toList();
        return analysis.analyze(context, blocks, batchTimeout).blocks().stream().map(block -> {
            var segment = indexed.get(block.id());
            return new ResultSegment(segment.groupId(), segment.start(), segment.block().text(), block.terms());
        }).toList();
    }

    private static ApiException analysisFailure() {
        return new ApiException(HttpStatus.BAD_GATEWAY,
                "READING_ANALYSIS_FAILED", "Không phân tích được đoạn văn. Hãy thử lại.");
    }

    private static void send(SseEmitter emitter, String event, Object data) throws IOException {
        emitter.send(SseEmitter.event().name(event).data(data, MediaType.APPLICATION_JSON));
    }
}

package site.thaonv.voca.ai;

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
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/reading")
public class PageAnalysisController {
    private static final long PAGE_TIMEOUT_MS = 15 * 60 * 1_000L;
    private final PageAnalysisService analysis;

    public PageAnalysisController(PageAnalysisService analysis) {
        this.analysis = analysis;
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
        try {
            send(emitter, "progress", Map.of("done", 0, "total", batches.size()));
            int done = 0;
            for (var batch : batches) {
                if (Thread.currentThread().isInterrupted()) return;
                var indexed = batch.stream().collect(Collectors.toMap(segment -> segment.block().id(), Function.identity()));
                var blocks = batch.stream().map(ReadingPage.Segment::block).toList();
                var result = analysis.analyze(context, blocks).blocks().stream().map(block -> {
                    var segment = indexed.get(block.id());
                    return new ResultSegment(segment.groupId(), segment.start(), segment.block().text(), block.terms());
                }).toList();
                send(emitter, "batch", Map.of("done", ++done, "total", batches.size(), "blocks", result));
            }
            send(emitter, "done", Map.of());
        } catch (IOException ignored) {
            // The tab disconnected while the server was sending the result.
        } catch (RuntimeException error) {
            if (Thread.currentThread().isInterrupted()) return;
            String code = error instanceof ApiException apiError ? apiError.getCode() : "READING_ANALYSIS_FAILED";
            String message = error instanceof ApiException ? error.getMessage() : "Không phân tích được trang. Hãy thử lại.";
            try {
                send(emitter, "failure", Map.of("code", code, "message", message));
            } catch (IOException ignored) {
                // The tab disconnected before receiving the error.
            }
        } finally {
            emitter.complete();
        }
    }

    private static void send(SseEmitter emitter, String event, Object data) throws IOException {
        emitter.send(SseEmitter.event().name(event).data(data, MediaType.APPLICATION_JSON));
    }
}

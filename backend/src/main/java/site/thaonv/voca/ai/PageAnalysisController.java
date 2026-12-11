package site.thaonv.voca.ai;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import site.thaonv.voca.user.UserPrincipal;

import java.util.List;

@RestController
@RequestMapping("/api/reading")
public class PageAnalysisController {
    private final PageAnalysisService analysis;

    public PageAnalysisController(PageAnalysisService analysis) {
        this.analysis = analysis;
    }

    public record AnalyzeRequest(List<PageAnalysisService.Block> blocks) {}

    @PostMapping("/analyze")
    public PageAnalysisService.Result analyze(@RequestBody AnalyzeRequest request,
                                               @AuthenticationPrincipal UserPrincipal principal) {
        return analysis.analyze(principal.id(), request.blocks());
    }
}

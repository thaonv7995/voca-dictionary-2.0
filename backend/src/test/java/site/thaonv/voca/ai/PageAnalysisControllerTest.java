package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import site.thaonv.voca.card.CardRepository;
import site.thaonv.voca.common.ApiResponseWrapper;
import site.thaonv.voca.common.GlobalExceptionHandler;
import site.thaonv.voca.user.UserPrincipal;

import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PageAnalysisControllerTest {
    @Test
    void acceptsFullHtmlAndStreamsResultsWithBrowserGroupCoordinates() throws Exception {
        var llm = mock(LlmClient.class);
        var resolver = mock(AiConfigResolver.class);
        var cards = mock(CardRepository.class);
        var json = new ObjectMapper();
        var config = new AiConfigResolver.LlmConfig("https://example.test", "test-key", "test");
        when(resolver.resolveLlm(1L)).thenReturn(config);
        when(cards.findByOwnerIdOrderByCreatedAtDesc(1L)).thenReturn(List.of());
        when(llm.complete(eq(config), anyList())).thenReturn("""
                {"blocks":[{"id":0,"chunks":[{"text":"Take off.","terms":[
                    {"surface":"Take off","lemma":"take off","meaningVi":"cất cánh"}
                ]}]}]}
                """);
        var mvc = MockMvcBuilders.standaloneSetup(new PageAnalysisController(new PageAnalysisService(llm, resolver, cards, json)))
                .setControllerAdvice(new ApiResponseWrapper(), new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();
        var principal = new UserPrincipal(1L, "learner@example.test", false);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
        try {
            String snapshotId = "7d75c137-05a5-46fe-8069-61753e168418";
            String html = "<html><head><script>PRIVATE_SCRIPT</script></head><body><p>"
                    + ReadingPageTest.marked(7, "  Take ") + "<b>" + ReadingPageTest.marked(7, "off") + "</b>"
                    + ReadingPageTest.marked(7, ".") + "</p></body></html>";
            var started = mvc.perform(post("/api/reading/analyze-page").accept(MediaType.TEXT_EVENT_STREAM, MediaType.APPLICATION_JSON)
                            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("snapshotId", snapshotId, "html", html))))
                    .andExpect(request().asyncStarted()).andReturn();
            mvc.perform(asyncDispatch(started)).andExpect(status().isOk())
                    .andExpect(content().string(containsString("event:progress")))
                    .andExpect(content().string(containsString("event:batch")))
                    .andExpect(content().string(containsString("\"id\":7,\"start\":2,\"text\":\"Take off.\"")))
                    .andExpect(content().string(containsString("\"surface\":\"Take off\"")))
                    .andExpect(content().string(containsString("event:done")));
            verify(llm).complete(eq(config), argThat(messages -> messages.getLast().get("content").equals(
                    "{\"blocks\":[{\"id\":0,\"text\":\"Take off.\"}]}")));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}

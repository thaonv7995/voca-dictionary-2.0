package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import site.thaonv.voca.card.CardRepository;
import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.common.ApiResponseWrapper;
import site.thaonv.voca.common.GlobalExceptionHandler;
import site.thaonv.voca.user.UserPrincipal;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PageAnalysisControllerTest {
    private final Duration batchTimeout = Duration.ofSeconds(120);
    private final LlmClient llm = mock(LlmClient.class);
    private final ObjectMapper json = new ObjectMapper();
    private final AiConfigResolver.LlmConfig config = new AiConfigResolver.LlmConfig("https://example.test", "test-key", "test");
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        var resolver = mock(AiConfigResolver.class);
        var cards = mock(CardRepository.class);
        when(resolver.resolveLlm(1L)).thenReturn(config);
        when(cards.findByOwnerIdOrderByCreatedAtDesc(1L)).thenReturn(List.of());
        var service = new PageAnalysisService(llm, resolver, cards, json);
        mvc = MockMvcBuilders.standaloneSetup(new PageAnalysisController(service, batchTimeout, 2))
                .setControllerAdvice(new ApiResponseWrapper(), new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();
        var principal = new UserPrincipal(1L, "learner@example.test", false);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private ResultActions analyzePage() throws Exception {
        String html = "<html><head><script>PRIVATE_SCRIPT</script></head><body><p>"
                + ReadingPageTest.marked(7, "  Take ") + "<b>" + ReadingPageTest.marked(7, "off") + "</b>"
                + ReadingPageTest.marked(7, ".") + "</p></body></html>";
        return analyzePage(html);
    }

    private ResultActions analyzePage(String html) throws Exception {
        String snapshotId = "7d75c137-05a5-46fe-8069-61753e168418";
        var started = mvc.perform(post("/api/reading/analyze-page").accept(MediaType.TEXT_EVENT_STREAM, MediaType.APPLICATION_JSON)
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("snapshotId", snapshotId, "html", html))))
                .andExpect(request().asyncStarted()).andReturn();
        return mvc.perform(asyncDispatch(started)).andExpect(status().isOk())
                .andExpect(content().string(containsString("event:progress")));
    }

    private String fourBatches() {
        return IntStream.range(0, 4).mapToObj(i -> "<p>" + ReadingPageTest.marked(50 + i,
                "Sample " + i + ". " + "word ".repeat(225)) + "</p>").collect(Collectors.joining());
    }

    @Test
    void sendsFirstReadyBatchAndKeepsGoingAfterAnIsolatedFailure() throws Exception {
        var firstStarted = new CountDownLatch(1);
        var thirdStarted = new CountDownLatch(1);
        var active = new AtomicInteger();
        var peak = new AtomicInteger();
        when(llm.complete(eq(config), anyList(), eq(batchTimeout))).thenAnswer(call -> {
            peak.accumulateAndGet(active.incrementAndGet(), Math::max);
            try {
                List<Map<String, Object>> messages = call.getArgument(1);
                int id = json.readTree((String) messages.getLast().get("content")).at("/blocks/0/id").asInt();
                if (id == 0) firstStarted.countDown();
                if (id == 1 && !firstStarted.await(3, TimeUnit.SECONDS)) throw new AssertionError("Missing first batch");
                if (id == 0 && !thirdStarted.await(3, TimeUnit.SECONDS)) throw new AssertionError("No concurrency");
                if (id == 2) {
                    thirdStarted.countDown();
                    throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "LLM_TIMEOUT", "Slow provider");
                }
                return "{\"blocks\":[{\"id\":" + id + ",\"chunks\":[]}]}";
            } finally {
                active.decrementAndGet();
            }
        });
        String stream = analyzePage(fourBatches()).andReturn().getResponse().getContentAsString();
        assertThat(peak.get()).isEqualTo(2);
        assertThat(stream).containsSubsequence("event:batch", "\"id\":51", "\"id\":50")
                .contains("\"id\":53", "event:done").doesNotContain("\"id\":52", "event:failure");
        assertThat(stream.substring(stream.indexOf("event:done"))).contains("\"failed\":1", "\"total\":4", "Slow provider");
        verify(llm, times(4)).complete(eq(config), anyList(), eq(batchTimeout));
    }

    @Test
    void stopsSubmittingAfterProviderRejection() throws Exception {
        when(llm.complete(eq(config), anyList(), eq(batchTimeout)))
                .thenThrow(new LlmClient.ProviderRejection("Rate limited"));
        analyzePage(fourBatches()).andExpect(content().string(containsString("event:failure")))
                .andExpect(content().string(containsString("Rate limited")));
        verify(llm, times(2)).complete(eq(config), anyList(), eq(batchTimeout));
    }

    @Test
    void acceptsFullHtmlAndStreamsResultsWithBrowserGroupCoordinates() throws Exception {
        when(llm.complete(eq(config), anyList(), eq(batchTimeout))).thenReturn("""
                {"blocks":[{"id":0,"chunks":[{"text":"Take off.","terms":[
                    {"surface":"Take off","lemma":"take off","meaningVi":"cất cánh"}
                ]}]}]}
                """);
        analyzePage().andExpect(content().string(containsString("event:batch")))
                .andExpect(content().string(containsString("\"id\":7,\"start\":2,\"text\":\"Take off.\"")))
                .andExpect(content().string(containsString("\"surface\":\"Take off\"")))
                .andExpect(content().string(containsString("event:done")));
        verify(llm).complete(eq(config), argThat(messages -> messages.getLast().get("content").equals(
                "{\"blocks\":[{\"id\":0,\"text\":\"Take off.\"}]}")), eq(batchTimeout));
    }

    @Test
    void streamsFirstResultsThenReviewsOnlyLongGapsOnceWithOriginalOffsets() throws Exception {
        String prefix = "  🌳 Take off. ";
        String gap = "we have plenty of time to set up the banquet and prepare the tables.";
        when(llm.complete(eq(config), anyList(), eq(batchTimeout))).thenReturn("""
                {"blocks":[{"id":0,"terms":[{"surface":"Take off","meaningVi":"cất cánh"}]}]}
                """, """
                {"blocks":[{"id":0,"terms":[{"surface":"set up the banquet","ipa":"/sɛt ʌp ðə ˈbæŋkwɪt/"}]}]}
                """);
        String stream = analyzePage("<p>" + ReadingPageTest.marked(12, prefix + gap) + "</p>")
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(stream).containsSubsequence("event:batch", "\"surface\":\"Take off\"", "event:batch",
                "\"id\":12,\"start\":" + prefix.length(), "\"ipa\":\"/sɛt ʌp ðə ˈbæŋkwɪt/\"", "event:done");
        verify(llm, times(2)).complete(eq(config), anyList(), eq(batchTimeout));
        verify(llm).complete(eq(config), argThat(messages -> messages.getLast().get("content")
                .equals("{\"blocks\":[{\"id\":0,\"text\":\"" + gap + "\"}]}")), eq(batchTimeout));
    }

    @Test
    void reportsTimeoutOnTheOpenStreamWithoutResendingTheBatch() throws Exception {
        when(llm.complete(eq(config), anyList(), eq(batchTimeout)))
                .thenThrow(new ApiException(HttpStatus.GATEWAY_TIMEOUT, "LLM_TIMEOUT", "Timeout message"));
        analyzePage().andExpect(content().string(containsString("event:failure")))
                .andExpect(content().string(containsString("\"code\":\"LLM_TIMEOUT\"")))
                .andExpect(content().string(containsString("\"message\":\"Timeout message\"")))
                .andExpect(content().string(not(containsString("event:done"))));
        verify(llm).complete(eq(config), anyList(), eq(batchTimeout));
    }
}

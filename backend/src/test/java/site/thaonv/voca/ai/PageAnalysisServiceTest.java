package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardRepository;
import site.thaonv.voca.common.ApiException;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PageAnalysisServiceTest {
    private final LlmClient llm = mock(LlmClient.class);
    private final AiConfigResolver config = mock(AiConfigResolver.class);
    private final CardRepository cards = mock(CardRepository.class);
    private final PageAnalysisService service = new PageAnalysisService(llm, config, cards, new ObjectMapper());

    @Test
    void resolvesPhrasesAndLemmasAgainstTheAuthenticatedVocabulary() {
        String paragraph = "We looked forward to the launch, then 学以致用.";
        var llmConfig = new AiConfigResolver.LlmConfig("https://example.com", "test-key", "test");
        when(config.resolveLlm(77L)).thenReturn(llmConfig);
        Card known = new Card();
        known.setLanguage("en");
        known.setWord("look forward to");
        known.setLevel("known");
        when(cards.findByOwnerIdOrderByCreatedAtDesc(77L)).thenReturn(List.of(known));
        when(llm.complete(eq(llmConfig), anyList(), eq(LlmClient.DEFAULT_TIMEOUT))).thenReturn("""
                {"blocks":[{"id":3,"chunks":[
                  {"text":"We looked forward to the launch","terms":[
                    {"surface":"looked forward to","lemma":"look forward to","meaningVi":"mong chờ"},
                    {"surface":"launch","lemma":"launch","meaningVi":"buổi ra mắt"}
                  ]},
                  {"text":"then 学以致用.","terms":[
                    {"surface":"学以致用","lemma":"学以致用","meaningVi":"học đi đôi với hành"}
                  ]}
                ]}]}
                """);

        var terms = service.analyze(77L, List.of(new PageAnalysisService.Block(3, paragraph))).blocks().getFirst().terms();
        assertEquals(3, terms.size());
        assertEquals("looked forward to", paragraph.substring(terms.get(0).start(), terms.get(0).end()));
        assertEquals("known", terms.get(0).level());
        assertEquals("We looked forward to the launch", terms.get(0).context());
        assertNull(terms.get(1).level());
        assertEquals("zh-CN", terms.get(2).language());
        verify(cards).findByOwnerIdOrderByCreatedAtDesc(77L);
    }

    @Test
    void ignoresHallucinationsAndDoesNotMatchInsideAnEnglishWord() {
        String paragraph = "A renewal feels new. A second renewal feels new.";
        String output = """
                {"blocks":[{"id":1,"chunks":[
                  {"text":"Imaginary clause","terms":[{"surface":"renewal"}]},
                  {"text":"A renewal feels new.","terms":[{"surface":"new"},{"surface":"missing"}]},
                  {"text":"A second renewal feels new.","terms":[{"surface":"new"}]}
                ]}]}
                """;
        var terms = service.interpret(List.of(new PageAnalysisService.Block(1, paragraph)), output, Map.of())
                .blocks().getFirst().terms();
        assertEquals(List.of(paragraph.indexOf("new."), paragraph.lastIndexOf("new.")),
                terms.stream().map(PageAnalysisService.Term::start).toList());
    }

    @Test
    void permitsSkippedEmptyBlocksAndRejectsMalformedResults() {
        var inputs = List.of(new PageAnalysisService.Block(1, "A word."), new PageAnalysisService.Block(2, "A second line."));
        var parsed = service.interpret(inputs, """
                {"blocks":[{"id":2,"chunks":[]}]}
                """, Map.of());
        assertEquals(List.of(new PageAnalysisService.AnalyzedBlock(1, List.of()),
                new PageAnalysisService.AnalyzedBlock(2, List.of())), parsed.blocks());
        assertThrows(ApiException.class, () -> service.interpret(inputs, "{}", Map.of()));
        assertThrows(ApiException.class, () -> service.analyze(77L, List.of(new PageAnalysisService.Block(1, "a".repeat(1501)))));
    }
}

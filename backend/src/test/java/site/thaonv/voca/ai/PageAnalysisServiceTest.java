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
        known.setIpa("/lʊk ˈfɔrwɚd tə/");
        when(cards.findByOwnerIdOrderByCreatedAtDesc(77L)).thenReturn(List.of(known));
        when(llm.complete(eq(llmConfig), anyList(), eq(LlmClient.DEFAULT_TIMEOUT))).thenReturn("""
                {"blocks":[{"id":3,"chunks":[
                  {"text":"We looked forward to the launch","terms":[
                    {"surface":"looked forward to","lemma":"look forward to","meaningVi":"mong chờ","ipa":"/lʊkt ˈfɔrwɚd tə/"},
                    {"surface":"launch","lemma":"launch","meaningVi":"buổi ra mắt"}
                  ]},
                  {"text":"then 学以致用.","terms":[
                    {"surface":"学以致用","lemma":"学以致用","meaningVi":"học đi đôi với hành","pinyin":"xué yǐ zhì yòng"}
                  ]}
                ]}]}
                """);

        var terms = service.analyze(77L, List.of(new PageAnalysisService.Block(3, paragraph))).blocks().getFirst().terms();
        assertEquals(3, terms.size());
        assertEquals("looked forward to", paragraph.substring(terms.get(0).start(), terms.get(0).end()));
        assertEquals("known", terms.get(0).level());
        assertEquals("/lʊkt ˈfɔrwɚd tə/", terms.get(0).ipa());
        assertEquals("/lʊk ˈfɔrwɚd tə/", terms.get(0).lemmaIpa());
        assertEquals("We looked forward to the launch", terms.get(0).context());
        assertNull(terms.get(1).level());
        assertEquals("zh-CN", terms.get(2).language());
        assertNull(terms.get(2).ipa());
        assertEquals("xué yǐ zhì yòng", terms.get(2).pronunciation());
        verify(cards).findByOwnerIdOrderByCreatedAtDesc(77L);
    }

    @Test
    void acceptsQuotedIdsAndKeepsDictionaryAndSurfaceIpaSeparate() {
        String output = """
                {"blocks":[{"id":"0","terms":[
                    {"word":"greet guests","pronunciation":"/ɡrit ɡɛsts/"},
                    {"surface":"applauded","lemma":"applaud","ipa":"/əˈplɔdɪd/","lemmaIpa":"/əˈplɔd/"},
                    {"surface":"again","ipa":" "}]},
                    {"id":2.3,"terms":[{"surface":"missed"}]}]}
                """;
        var terms = service.interpret(List.of(new PageAnalysisService.Block(0, "Greet guests. They applauded again.")),
                output, Map.of()).blocks().getFirst().terms();
        assertEquals(3, terms.size());
        assertEquals("/ɡrit ɡɛsts/", terms.getFirst().ipa());
        assertEquals("/əˈplɔdɪd/", terms.get(1).ipa());
        assertEquals("/əˈplɔd/", terms.get(1).lemmaIpa());
        assertNull(terms.get(2).ipa());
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
    void mapsReorderedPhrasesAndTypographicVariantsToExactBrowserOffsets() {
        String paragraph = "🌿 She’ll  set\u00a0up the banquet. An ex‑wife’s gift. She’ll set up the banquet.";
        String output = """
                {"blocks":[{"id":4,"terms":[
                    {"surface":"ex-wife's gift","meaningVi":"món quà"},
                    {"surface":"she'll set up the banquet","lemma":"set up the banquet"},
                    {"surface":"banquet"},
                    {"surface":"She'll set up the banquet"},
                    {"surface":"missing phrase"}
                ]}]}
                """;
        var terms = service.interpret(List.of(new PageAnalysisService.Block(4, paragraph)), output, Map.of())
                .blocks().getFirst().terms();
        assertEquals(List.of("She’ll  set\u00a0up the banquet", "ex‑wife’s gift", "She’ll set up the banquet"),
                terms.stream().map(PageAnalysisService.Term::surface).toList());
        for (var term : terms) assertEquals(term.surface(), paragraph.substring(term.start(), term.end()));
        assertEquals("An ex‑wife’s gift.", terms.get(1).context());
    }

    @Test
    void toleratesDifferentQuoteStylesInLegacyChunksWithoutMatchingUnrelatedText() {
        String paragraph = "My friend’s \u201cnew\u201d job is part‑time.";
        String output = """
                {"blocks":[{"id":5,"chunks":[
                    {"text":"My friend's “new” job is part-time.","terms":[
                        {"surface":"part-time"},{"surface":"MY FRIEND'S"}]},
                    {"text":"This is a different quote","terms":[{"surface":"job"}]}
                ]}]}
                """;
        var terms = service.interpret(List.of(new PageAnalysisService.Block(5, paragraph)), output, Map.of())
                .blocks().getFirst().terms();
        assertEquals(List.of("My friend’s", "part‑time"), terms.stream().map(PageAnalysisService.Term::surface).toList());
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

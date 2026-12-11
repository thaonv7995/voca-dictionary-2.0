package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import site.thaonv.voca.card.CardService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CardGenerationServiceTest {
    private final LlmClient llm = mock(LlmClient.class);
    private final AiConfigResolver resolver = mock(AiConfigResolver.class);
    private final CardService cards = mock(CardService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final CardGenerationService service =
            new CardGenerationService(llm, resolver, new PracticePrompts(mapper), cards, mapper);

    @Test
    void extensionKeepsTheWholePhraseWhenTheModelReturnsAnotherHeadword() {
        mockGeneratedWord("look");

        service.createFromWord(7L, "look forward to", "en", true);

        assertEquals("look forward to", savedInput().word());
    }

    @Test
    void otherClientsStillUseTheGeneratedHeadword() {
        mockGeneratedWord("receive");

        service.createFromWord(7L, "recieve", "en");

        assertEquals("receive", savedInput().word());
    }

    private void mockGeneratedWord(String word) {
        var config = new AiConfigResolver.LlmConfig("http://localhost", "mock", "mock");
        when(resolver.resolveLlm(7L)).thenReturn(config);
        when(llm.complete(eq(config), anyList())).thenReturn("[{\"word\":\"" + word + "\"}]");
    }

    private CardService.CardInput savedInput() {
        var input = ArgumentCaptor.forClass(CardService.CardInput.class);
        verify(cards).create(input.capture(), eq(7L));
        return input.getValue();
    }
}

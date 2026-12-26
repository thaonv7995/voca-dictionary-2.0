package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardDto;
import site.thaonv.voca.card.CardService;
import site.thaonv.voca.common.ApiException;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class CardGenerationServiceTest {
    private final LlmClient llm = mock(LlmClient.class);
    private final AiConfigResolver resolver = mock(AiConfigResolver.class);
    private final CardService cards = mock(CardService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    /** Background work is queued here and run by the test, so "before" and "after" are both observable. */
    private final List<Runnable> queued = new ArrayList<>();
    private final Executor background = queued::add;
    private final CardGenerationService service =
            new CardGenerationService(llm, resolver, new PracticePrompts(mapper), cards, mapper, background);
    private final AiConfigResolver.LlmConfig config = new AiConfigResolver.LlmConfig("http://localhost", "mock", "mock");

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

    @Test
    void aWordTheUserAlreadyHasIsAConflictAndCostsNoLlmCall() {
        when(cards.findOwn(7L, "en", "apple")).thenReturn(card(5L, "apple", CardService.STATUS_READY));

        ApiException sync = assertThrows(ApiException.class, () -> service.createFromWord(7L, "apple", "en"));
        ApiException async = assertThrows(ApiException.class, () -> service.createFromWordAsync(7L, " apple ", "en"));

        assertEquals("CARD_EXISTS", sync.getCode());
        assertEquals(HttpStatus.CONFLICT, async.getStatus());
        verifyNoInteractions(llm);
    }

    @Test
    void aWordStillBeingGeneratedIsAConflictNotASecondGeneration() {
        when(cards.findOwn(7L, "en", "apple")).thenReturn(card(5L, "apple", CardService.STATUS_PENDING));

        assertThrows(ApiException.class, () -> service.createFromWordAsync(7L, "apple", "en"));

        verify(cards, never()).createPending(anyString(), anyString(), anyLong());
        assertEquals(0, queued.size());
    }

    @Test
    void aWordSomeoneAlreadyGeneratedIsCopiedWithoutCallingTheLlm() {
        Card shared = card(9L, "apple", CardService.STATUS_READY);
        CardDto copy = dto(21L, "apple", CardService.STATUS_READY);
        when(cards.findReusable("en", "apple")).thenReturn(shared);
        when(cards.copyToUser(shared, 7L)).thenReturn(copy);

        assertSame(copy, service.createFromWord(7L, "apple", "en"));
        assertSame(copy, service.createFromWordAsync(7L, "apple", "en"));

        verifyNoInteractions(llm);
        assertEquals(0, queued.size());
    }

    @Test
    void asyncReturnsThePendingCardBeforeTheLlmIsCalledThenFillsItIn() {
        mockGeneratedWord("receive");
        CardDto pending = dto(31L, "recieve", CardService.STATUS_PENDING);
        when(cards.createPending("recieve", "en", 7L)).thenReturn(pending);

        CardDto returned = service.createFromWordAsync(7L, "recieve", "en");

        assertSame(pending, returned);
        verifyNoInteractions(llm);
        assertEquals(1, queued.size());

        queued.get(0).run();

        var input = ArgumentCaptor.forClass(CardService.CardInput.class);
        verify(cards).applyGenerated(eq(31L), input.capture());
        // The slug was handed out already, so the card keeps the word it was saved under.
        assertEquals("recieve", input.getValue().word());
        verify(cards, never()).setGenerationStatus(anyLong(), anyString());
    }

    @Test
    void asyncMarksTheCardFailedWhenTheLlmFails() {
        when(resolver.resolveCardLlm(7L)).thenReturn(config);
        when(llm.complete(eq(config), anyList()))
                .thenThrow(new ApiException(HttpStatus.GATEWAY_TIMEOUT, "LLM_TIMEOUT", "timeout"));
        when(cards.createPending("apple", "en", 7L)).thenReturn(dto(31L, "apple", CardService.STATUS_PENDING));

        service.createFromWordAsync(7L, "apple", "en");
        queued.get(0).run();

        verify(cards).setGenerationStatus(31L, CardService.STATUS_FAILED);
        verify(cards, never()).applyGenerated(anyLong(), any());
    }

    @Test
    void asyncMarksTheCardFailedWhenTheLlmAnswerIsNotACard() {
        when(resolver.resolveCardLlm(7L)).thenReturn(config);
        when(llm.complete(eq(config), anyList())).thenReturn("sorry, I cannot help with that");
        when(cards.createPending("apple", "en", 7L)).thenReturn(dto(31L, "apple", CardService.STATUS_PENDING));

        service.createFromWordAsync(7L, "apple", "en");
        queued.get(0).run();

        verify(cards).setGenerationStatus(31L, CardService.STATUS_FAILED);
    }

    @Test
    void asyncFailsTheRequestItselfWhenNoLlmIsConfigured() {
        when(resolver.resolveCardLlm(7L))
                .thenThrow(new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "LLM_NOT_CONFIGURED", "none"));

        ApiException ex = assertThrows(ApiException.class, () -> service.createFromWordAsync(7L, "apple", "en"));

        assertEquals("LLM_NOT_CONFIGURED", ex.getCode());
        verify(cards, never()).createPending(anyString(), anyString(), anyLong());
        assertEquals(0, queued.size());
    }

    @Test
    void creatingAFailedWordAgainRegeneratesTheSameCard() {
        mockGeneratedWord("apple");
        when(cards.findOwn(7L, "en", "apple")).thenReturn(card(5L, "apple", CardService.STATUS_FAILED));
        when(cards.setGenerationStatus(5L, CardService.STATUS_PENDING)).thenReturn(dto(5L, "apple", CardService.STATUS_PENDING));

        service.createFromWord(7L, "apple", "en");
        verify(cards).applyGenerated(eq(5L), any());
        verify(cards, never()).create(any(), anyLong());

        CardDto pending = service.createFromWordAsync(7L, "apple", "en");
        assertEquals(CardService.STATUS_PENDING, pending.generationStatus());
        verify(cards, never()).createPending(anyString(), anyString(), anyLong());
        queued.get(0).run();
        verify(cards, org.mockito.Mockito.times(2)).applyGenerated(eq(5L), any());
    }

    @Test
    void interruptedGenerationsAreFlaggedAtStartup() {
        when(cards.failOrphanedGenerations()).thenReturn(2);

        service.recoverOrphanedGenerations();

        verify(cards).failOrphanedGenerations();
    }

    @Test
    void blankWordIsRejected() {
        assertEquals("MISSING_WORD",
                assertThrows(ApiException.class, () -> service.createFromWordAsync(7L, "  ", "en")).getCode());
        assertEquals("MISSING_WORD",
                assertThrows(ApiException.class, () -> service.createFromWord(7L, null, "en")).getCode());
    }

    private void mockGeneratedWord(String word) {
        when(resolver.resolveCardLlm(7L)).thenReturn(config);
        when(llm.complete(eq(config), anyList())).thenReturn("[{\"word\":\"" + word + "\"}]");
    }

    private CardService.CardInput savedInput() {
        var input = ArgumentCaptor.forClass(CardService.CardInput.class);
        verify(cards).create(input.capture(), eq(7L));
        return input.getValue();
    }

    private static Card card(Long id, String word, String status) {
        Card c = new Card();
        c.setId(id);
        c.setWord(word);
        c.setLanguage("en");
        c.setGenerationStatus(status);
        return c;
    }

    private static CardDto dto(Long id, String word, String status) {
        return new CardDto(id, word, word, "en", null, null, null, null, null, List.of(), List.of(), null, null,
                null, null, List.of(), null, null, null, null, null, false, null, null, status);
    }
}

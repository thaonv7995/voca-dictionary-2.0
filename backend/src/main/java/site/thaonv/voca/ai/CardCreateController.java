package site.thaonv.voca.ai;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import site.thaonv.voca.apikey.ApiKeyPrincipal;
import site.thaonv.voca.card.CardDto;
import site.thaonv.voca.card.CardService;
import site.thaonv.voca.user.UserPrincipal;

/**
 * Card creation via LLM (no PNG). App path uses JWT; public path uses an API key with scope cards:create.
 *
 * <p>{@code "async": true} answers 202 with the saved card as soon as the word is stored
 * ({@code generationStatus} "pending" until the LLM has filled it in). Without it the request
 * waits for the LLM and answers 200 with the finished card, exactly as before.
 */
@RestController
public class CardCreateController {

    private final CardGenerationService generation;

    public CardCreateController(CardGenerationService generation) {
        this.generation = generation;
    }

    public record CreateRequest(String word, String language, boolean preserveWord, boolean async) {
    }

    @PostMapping("/api/cards/create")
    public ResponseEntity<CardDto> createForApp(@RequestBody CreateRequest req, @AuthenticationPrincipal UserPrincipal principal) {
        if (req.async()) {
            return answer(generation.createFromWordAsync(principal.id(), req.word(), req.language()));
        }
        return answer(generation.createFromWord(principal.id(), req.word(), req.language(), req.preserveWord()));
    }

    @PostMapping("/v1/cards/create")
    @PreAuthorize("hasAuthority('SCOPE_cards:create')")
    public ResponseEntity<CardDto> createForThirdParty(@RequestBody CreateRequest req, @AuthenticationPrincipal ApiKeyPrincipal principal) {
        Long owner = ApiKeyPrincipal.requireOwner(principal);
        if (req.async()) {
            return answer(generation.createFromWordAsync(owner, req.word(), req.language()));
        }
        return answer(generation.createFromWord(owner, req.word(), req.language()));
    }

    /** 202 while the content is still being generated, 200 once the card is complete. */
    private static ResponseEntity<CardDto> answer(CardDto card) {
        boolean pending = card != null && CardService.STATUS_PENDING.equals(card.generationStatus());
        return ResponseEntity.status(pending ? HttpStatus.ACCEPTED : HttpStatus.OK).body(card);
    }
}

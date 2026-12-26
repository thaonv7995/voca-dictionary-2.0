package site.thaonv.voca.apikey;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ApiKeyServiceTest {

    private final ApiKeyRepository repo = mock(ApiKeyRepository.class);
    private final ApiKeyService service = new ApiKeyService(repo);

    private ApiKeyService.IssuedKey issue(Instant expiresAt) {
        ApiClient client = new ApiClient();
        client.setId(3L);
        client.setName("bilingual");
        client.setOwnerUserId(7L);
        when(repo.save(any(ApiKey.class))).thenAnswer(inv -> {
            ApiKey k = inv.getArgument(0);
            k.setId(11L);
            return k;
        });
        ApiKeyService.IssuedKey issued = service.issue(client, "k", List.of("cards:read", "audio:read"), expiresAt);
        when(repo.findByKeyHash(issued.key().getKeyHash())).thenReturn(Optional.of(issued.key()));
        return issued;
    }

    @Test
    void repeatedRequestsWithTheSameKeyHitTheDatabaseOnce() {
        ApiKeyService.IssuedKey issued = issue(null);

        for (int i = 0; i < 50; i++) {
            ApiKeyService.VerifiedKey verified = service.verify(issued.plaintext()).orElseThrow();
            assertEquals(11L, verified.keyId());
            assertEquals(7L, verified.ownerUserId());
            assertEquals(java.util.Set.of("cards:read", "audio:read"), verified.scopes());
        }

        verify(repo, times(1)).findByKeyHash(anyString());
        verify(repo, times(1)).touchLastUsed(eq(11L), any(Instant.class));
    }

    @Test
    void revokedKeyStopsWorkingImmediately() {
        ApiKeyService.IssuedKey issued = issue(null);
        assertTrue(service.verify(issued.plaintext()).isPresent());

        service.revoke(issued.key());

        assertTrue(service.verify(issued.plaintext()).isEmpty());
        assertEquals("revoked", issued.key().getStatus());
    }

    @Test
    void deletedKeyStopsWorkingImmediately() {
        ApiKeyService.IssuedKey issued = issue(null);
        assertTrue(service.verify(issued.plaintext()).isPresent());

        service.delete(issued.key());
        when(repo.findByKeyHash(anyString())).thenReturn(Optional.empty());

        assertTrue(service.verify(issued.plaintext()).isEmpty());
        verify(repo).delete(issued.key());
    }

    @Test
    void aCachedKeyStillExpiresOnTime() throws Exception {
        ApiKeyService.IssuedKey issued = issue(Instant.now().plusMillis(150));
        assertTrue(service.verify(issued.plaintext()).isPresent());

        Thread.sleep(250);

        assertTrue(service.verify(issued.plaintext()).isEmpty());
    }

    @Test
    void unknownOrMalformedKeysAreRejected() {
        when(repo.findByKeyHash(anyString())).thenReturn(Optional.empty());

        assertTrue(service.verify(null).isEmpty());
        assertTrue(service.verify("not-a-voca-key").isEmpty());
        assertTrue(service.verify("voca_unknown").isEmpty());
        assertTrue(service.verify("voca_unknown").isEmpty());
        // Unknown keys are not cached, so each attempt is checked against the database.
        verify(repo, times(2)).findByKeyHash(anyString());
    }

    @Test
    void suspendedClientIsRejected() {
        ApiKeyService.IssuedKey issued = issue(null);
        issued.key().getClient().setStatus("suspended");

        assertTrue(service.verify(issued.plaintext()).isEmpty());
    }

    @Test
    void aFailedLastUsedWriteDoesNotFailTheRequest() {
        ApiKeyService.IssuedKey issued = issue(null);
        doThrow(new IllegalStateException("db down")).when(repo).touchLastUsed(any(), any());

        assertTrue(service.verify(issued.plaintext()).isPresent());
    }
}

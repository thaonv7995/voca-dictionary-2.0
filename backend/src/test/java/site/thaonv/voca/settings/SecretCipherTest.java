package site.thaonv.voca.settings;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SecretCipherTest {

    private static final String JWT = "a-real-jwt-secret-that-is-long-enough-000000001";
    private static final String DEV_JWT = "dev-only-change-me-please-32bytes-minimum-secret-key-0001";

    @Test
    void sealedValueHidesTheKeyAndOpensAgain() {
        SecretCipher cipher = new SecretCipher("", JWT);

        String sealed = cipher.seal("sk-live-123456");

        assertTrue(SecretCipher.isSealed(sealed));
        assertFalse(sealed.contains("sk-live-123456"));
        assertEquals("sk-live-123456", cipher.open(sealed));
        assertNotEquals(sealed, cipher.seal("sk-live-123456"), "a fresh IV is used every time");
        assertFalse(cipher.needsReseal(sealed));
    }

    @Test
    void legacyPlainTextIsReadableAndFlaggedForSealing() {
        SecretCipher cipher = new SecretCipher("", JWT);

        assertEquals("sk-plain", cipher.open("sk-plain"));
        assertTrue(cipher.needsReseal("sk-plain"));
        assertNull(cipher.open(null));
        assertNull(cipher.open("  "));
        assertNull(cipher.seal(" "));
        assertFalse(cipher.needsReseal(null));
    }

    @Test
    void sealingTwiceDoesNotDoubleEncrypt() {
        SecretCipher cipher = new SecretCipher("", JWT);
        String sealed = cipher.seal("sk-1");
        assertEquals(sealed, cipher.seal(sealed));
    }

    @Test
    void aDifferentSecretCannotOpenTheValue() {
        String sealed = new SecretCipher("", JWT).seal("sk-1");

        assertNull(new SecretCipher("", "another-jwt-secret-that-is-long-enough-00000002").open(sealed));
        assertNull(new SecretCipher("", JWT).open("enc:v1:not-base64!!"));
        assertNull(new SecretCipher("", JWT).open("enc:v1:AAAA"));
    }

    @Test
    void addingADedicatedSecretsKeyLaterKeepsOldValuesReadable() {
        String sealedWithJwt = new SecretCipher("", JWT).seal("sk-1");
        SecretCipher upgraded = new SecretCipher("dedicated-secrets-key", JWT);

        assertEquals("sk-1", upgraded.open(sealedWithJwt));
        assertTrue(upgraded.needsReseal(sealedWithJwt));

        String resealed = upgraded.seal(upgraded.open(sealedWithJwt));
        assertFalse(upgraded.needsReseal(resealed));
        // ...and the new value no longer depends on the JWT secret.
        assertEquals("sk-1", new SecretCipher("dedicated-secrets-key", "rotated-jwt-secret-000000000000000000003").open(resealed));
    }

    @Test
    void replacingTheDevelopmentJwtSecretKeepsOldValuesReadable() {
        String sealedWithDevDefault = new SecretCipher("", DEV_JWT).seal("sk-1");
        SecretCipher production = new SecretCipher("", JWT);

        assertEquals("sk-1", production.open(sealedWithDevDefault));
        assertTrue(production.needsReseal(sealedWithDevDefault));
    }

    @Test
    void refusesToStartWithoutAnySecret() {
        assertThrows(IllegalStateException.class, () -> new SecretCipher("", ""));
    }
}

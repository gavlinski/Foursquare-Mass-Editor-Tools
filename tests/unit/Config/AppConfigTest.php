<?php
declare(strict_types=1);

namespace ElioTools\Tests\Config;

use ElioTools\Config\AppConfig;
use PHPUnit\Framework\TestCase;

final class AppConfigTest extends TestCase
{
    public function testProvidesDeterministicDefaultsForAnInjectedEnvironment(): void
    {
        $config = new AppConfig([]);

        self::assertSame('https://localhost/4sqmet', $config->get('redirect_uri'));
        self::assertSame('production', $config->get('app_env'));
        self::assertFalse($config->get('app_debug'));
        self::assertSame(1440, $config->get('session_lifetime'));
        self::assertTrue($config->get('session_secure'));
        self::assertTrue($config->get('session_httponly'));
        self::assertTrue($config->get('cookie_secure'));
        self::assertTrue($config->get('cookie_httponly'));
        self::assertSame('Lax', $config->get('cookie_samesite'));
        self::assertSame('fallback', $config->get('missing', 'fallback'));
    }

    public function testParsesInjectedEnvironmentValuesAndNormalizesSameSite(): void
    {
        $config = new AppConfig([
            'FOURSQUARE_CLIENT_KEY' => 'client-from-env',
            'FOURSQUARE_CLIENT_SECRET' => 'secret-from-env',
            'FOURSQUARE_REDIRECT_URI' => 'https://example.test/callback',
            'APP_ENV' => 'testing',
            'APP_DEBUG' => 'true',
            'APP_URL' => 'https://example.test',
            'SESSION_LIFETIME' => '900',
            'SESSION_SECURE' => 'false',
            'SESSION_HTTPONLY' => 'invalid',
            'COOKIE_SECURE' => '',
            'COOKIE_HTTPONLY' => '0',
            'COOKIE_SAMESITE' => ' sTrIcT ',
        ]);

        self::assertSame('client-from-env', $config->get('client_key'));
        self::assertSame('secret-from-env', $config->get('client_secret'));
        self::assertSame('https://example.test/callback', $config->get('redirect_uri'));
        self::assertSame('testing', $config->get('app_env'));
        self::assertTrue($config->get('app_debug'));
        self::assertSame('https://example.test', $config->get('app_url'));
        self::assertSame(900, $config->get('session_lifetime'));
        self::assertFalse($config->get('session_secure'));
        self::assertTrue($config->get('session_httponly'));
        self::assertTrue($config->get('cookie_secure'));
        self::assertFalse($config->get('cookie_httponly'));
        self::assertSame('Strict', $config->get('cookie_samesite'));
    }

    public function testInvalidValuesUseDefaultsAndEnvironmentOverridesLegacyCredentials(): void
    {
        $config = new AppConfig([
            'FOURSQUARE_CLIENT_KEY' => 'environment-key',
            'SESSION_LIFETIME' => 'not-an-integer',
            'COOKIE_SAMESITE' => 'invalid',
        ], [
            'client_key' => 'legacy-key',
            'client_secret' => 'legacy-secret',
            'redirect_uri' => 'https://legacy.example/callback',
        ]);

        self::assertSame('environment-key', $config->get('client_key'));
        self::assertSame('legacy-secret', $config->get('client_secret'));
        self::assertSame('https://legacy.example/callback', $config->get('redirect_uri'));
        self::assertSame(1440, $config->get('session_lifetime'));
        self::assertSame('Lax', $config->get('cookie_samesite'));
    }

    public function testAllReturnsTheResolvedConfiguration(): void
    {
        $config = new AppConfig(['APP_ENV' => 'testing']);

        self::assertSame('testing', $config->all()['app_env']);
        self::assertSame($config->get('session_lifetime'), $config->all()['session_lifetime']);
    }
}

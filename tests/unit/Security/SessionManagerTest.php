<?php
declare(strict_types=1);

namespace ElioTools\Tests\Security;

use ElioTools\Config\AppConfig;
use ElioTools\Security\SessionManager;
use PHPUnit\Framework\TestCase;

final class SessionManagerTest extends TestCase
{
    private array $originalSession;
    private array $originalCookies;
    private array $originalServer;
    private int $originalOutputBufferLevel;
    private string|false $originalGcMaxLifetime;

    protected function setUp(): void
    {
        parent::setUp();

        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
            session_id('');
        }

        $this->originalSession = $_SESSION ?? [];
        $this->originalCookies = $_COOKIE;
        $this->originalServer = $_SERVER;
        $this->originalOutputBufferLevel = ob_get_level();
        $this->originalGcMaxLifetime = ini_get('session.gc_maxlifetime');
        $_SESSION = [];
        $_COOKIE = [];
    }

    protected function tearDown(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }

        session_id('');
        if ($this->originalGcMaxLifetime !== false) {
            ini_set('session.gc_maxlifetime', $this->originalGcMaxLifetime);
        }
        while (ob_get_level() > $this->originalOutputBufferLevel) {
            ob_end_clean();
        }
        $_SESSION = $this->originalSession;
        $_COOKIE = $this->originalCookies;
        $_SERVER = $this->originalServer;

        parent::tearDown();
    }

    public function testManagesSessionValuesAndDefaults(): void
    {
        $manager = new SessionManager(new AppConfig([]));

        self::assertSame('fallback', $manager->get('unknown', 'fallback'));
        self::assertFalse($manager->has('nullable'));

        $manager->set('name', 'Elio');
        $manager->set('nullable', null);

        self::assertSame('Elio', $manager->get('name'));
        self::assertTrue($manager->has('name'));
        self::assertFalse($manager->has('nullable'));

        $manager->remove('name');

        self::assertFalse($manager->has('name'));
    }

    public function testRestoresOnlyValidTokensFromCookies(): void
    {
        $manager = new SessionManager(new AppConfig([]));
        $_COOKIE['oauth_token'] = 'valid-token';

        self::assertSame('valid-token', $manager->restoreTokenFromCookie());
        self::assertSame('valid-token', $_SESSION['oauth_token']);

        foreach (['', '0', 'undefined', 'null', 123] as $invalidToken) {
            $_COOKIE['oauth_token'] = $invalidToken;
            self::assertNull($manager->restoreTokenFromCookie());
        }
    }

    public function testAccessTokenPrefersSessionThenRestoresCookie(): void
    {
        $manager = new SessionManager(new AppConfig([]));
        $_SESSION['oauth_token'] = 'session-token';
        $_COOKIE['oauth_token'] = 'cookie-token';

        self::assertSame('session-token', $manager->getAccessToken());

        $_SESSION['oauth_token'] = 'undefined';

        self::assertSame('cookie-token', $manager->getAccessToken());
    }

    public function testStartsAndDestroysSessionWithConfiguredCookieOptions(): void
    {
        $_SERVER['HTTPS'] = 'on';
        $manager = new SessionManager(new AppConfig([
            'SESSION_LIFETIME' => '600',
            'SESSION_SECURE' => 'true',
            'SESSION_HTTPONLY' => 'true',
            'COOKIE_SAMESITE' => 'Strict',
        ]));

        $manager->start(['use_cookies' => false]);

        self::assertSame(PHP_SESSION_ACTIVE, session_status());
        self::assertTrue($manager->has('regenerated'));
        self::assertTrue(session_get_cookie_params()['secure']);
        self::assertTrue(session_get_cookie_params()['httponly']);
        self::assertSame('Lax', session_get_cookie_params()['samesite']);
        self::assertSame(600, (int) ini_get('session.gc_maxlifetime'));

        $manager->destroy();

        self::assertSame(PHP_SESSION_NONE, session_status());
    }
}

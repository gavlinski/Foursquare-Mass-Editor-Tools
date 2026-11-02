<?php
declare(strict_types=1);

namespace ElioTools\Config;

use Dotenv\Dotenv;

class AppConfig
{
    private array $config;

    public function __construct(?array $environment = null, ?array $legacyCredentials = null)
    {
        $injectedEnvironment = $environment !== null;

        if (!$injectedEnvironment) {
            if (file_exists(__DIR__ . '/../../.env')) {
                $dotenv = Dotenv::createImmutable(__DIR__ . '/../..');
                $dotenv->load();
            }

            $environment = $_ENV;
        }

        if (!$injectedEnvironment && $legacyCredentials === null && file_exists(__DIR__ . '/../../includes/app_credentials.php')) {
            require_once __DIR__ . '/../../includes/app_credentials.php';

            $legacyCredentials = [
                'client_key' => $client_key ?? '',
                'client_secret' => $client_secret ?? '',
                'redirect_uri' => $redirect_uri ?? 'https://localhost/4sqmet',
            ];
        }

        $environment ??= [];
        $legacyCredentials ??= [];

        $this->config = [
            'client_key' => $environment['FOURSQUARE_CLIENT_KEY'] ?? $legacyCredentials['client_key'] ?? '',
            'client_secret' => $environment['FOURSQUARE_CLIENT_SECRET'] ?? $legacyCredentials['client_secret'] ?? '',
            'redirect_uri' => $environment['FOURSQUARE_REDIRECT_URI'] ?? $legacyCredentials['redirect_uri'] ?? 'https://localhost/4sqmet',
            'app_env' => $injectedEnvironment
                ? ($environment['APP_ENV'] ?? 'production')
                : (getenv('APP_ENV') ?: ($environment['APP_ENV'] ?? 'production')),
            'app_debug' => filter_var($environment['APP_DEBUG'] ?? false, FILTER_VALIDATE_BOOLEAN),
            'app_url' => $environment['APP_URL'] ?? 'https://localhost/4sqmet',
            'session_lifetime' => $this->getEnvInt('SESSION_LIFETIME', 1440, $environment, !$injectedEnvironment),
            'session_secure' => $this->getEnvBool('SESSION_SECURE', true, $environment, !$injectedEnvironment),
            'session_httponly' => $this->getEnvBool('SESSION_HTTPONLY', true, $environment, !$injectedEnvironment),
            'cookie_secure' => $this->getEnvBool('COOKIE_SECURE', true, $environment, !$injectedEnvironment),
            'cookie_httponly' => $this->getEnvBool('COOKIE_HTTPONLY', true, $environment, !$injectedEnvironment),
            'cookie_samesite' => $this->normalizeSameSite((string) ($environment['COOKIE_SAMESITE'] ?? 'Lax')),
        ];
    }

    public function get(string $key, mixed $default = null): mixed
    {
        return $this->config[$key] ?? $default;
    }

    public function all(): array
    {
        return $this->config;
    }

    private function getEnvBool(string $key, bool $default, array $environment, bool $useProcessEnvironment): bool
    {
        $value = $this->getEnvValue($key, $environment, $useProcessEnvironment);

        if ($value === false || $value === null || $value === '') {
            return $default;
        }

        $parsed = filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);

        return $parsed ?? $default;
    }

    private function getEnvInt(string $key, int $default, array $environment, bool $useProcessEnvironment): int
    {
        $value = $this->getEnvValue($key, $environment, $useProcessEnvironment);

        if ($value === false || $value === null || $value === '') {
            return $default;
        }

        $parsed = filter_var($value, FILTER_VALIDATE_INT);

        return $parsed === false ? $default : $parsed;
    }

    private function getEnvValue(string $key, array $environment, bool $useProcessEnvironment): mixed
    {
        if (isset($environment[$key])) {
            return $environment[$key];
        }

        return $useProcessEnvironment ? getenv($key) : null;
    }

    private function normalizeSameSite(string $value): string
    {
        $normalized = ucfirst(strtolower(trim($value)));

        return in_array($normalized, ['Lax', 'Strict', 'None'], true) ? $normalized : 'Lax';
    }
}

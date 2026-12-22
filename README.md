# Foursquare Mass Editor Tools (Elio Tools)

**Version 3.5.2** - Opening-Hours and Editor Usability Improvements

A comprehensive collection of **Superuser Tools** for Foursquare venues mass/bulk editing and searching, powered by the Foursquare API v2. This project has been **completely modernized** with a hybrid architecture combining modern PHP 8.5.14+ features with legacy compatibility.

## 🚀 Version 3.5.2 Highlights

- ✅ Open the hours editor directly from a venue row and select day ranges with Shift-click
- ✅ Paste time intervals with minutes and vertical-bar separators, with clearer validation errors
- ✅ Share editable-field preferences across import and search panels
- ✅ Use consistent application dialogs and inline feedback for affected actions

## 🎯 Key Features

### Import & Export
- 📄 Import full data from UTF-8 CSV files
- 🌐 Import venues from public web pages
- ✏️ Manually enter venue IDs or URLs
- 🏬 Import venues located inside another place (such as a shopping mall or airport)
- 🔗 URL parameter support: `load.php?venues=id1,id2,id3`
- 📊 Export to CSV, URLs only, or editing reports

### Editing Capabilities
- ✏️ Mass editing of almost all venue fields
- 🏷️ Category management with hierarchical tree and API autocomplete search
- 🏢 Chain search, assignment, primary selection, and editing
- 🕒 Bulk opening-hours editing with multiple intervals, overnight hours, and 24/7
- 🚩 All types of venue flagging
- 📍 Google Maps integration with location markers
- 🔍 Advanced search using Foursquare API

Select **Horas** to edit the API-format string directly in each row; a tooltip shows a readable schedule when available. The field includes named segments in the API format (`day,start,end,label`), so labels such as `Lojas` remain visible and are preserved when editing other days in the modal. Direct edits are submitted without local validation, so the API determines whether they are accepted. The editor reuses existing structured or safely reconstructible hours and requests `/hours` only when those details are unavailable.

Focusing an empty **Horas** field offers Brazilian commercial, administrative and shopping-center schedules; selecting one fills the editable API-format value, including the Sunday `Lojas` segment. Press Escape to dismiss an active suggestion or autocomplete list without closing its dialog.

For validated edits, use **Mais > Editar > Horas**, or focus a row's hours field and activate its pencil shortcut, identified by the **Editar horas** tooltip. The shortcut initially targets only that venue without changing the row selection; checking the option applies to all eligible venues, and unchecking it returns to the original venue. When opened from the menu, the checkbox applies changes to all eligible venues when checked, or only selected venues when unchecked. It defaults to checked without a selection and unchecked otherwise; without either, select venues or check it to apply. The manual editor and paste mode share the proposal displayed at the top; the link below the editor switches modes without discarding drafts. Existing hours appear when one venue is targeted or all targets have the same readable schedule; the X removes the displayed interval.

In the manual editor, select days and enter opening and closing times with local suggestions and an optional label. Click a day and then Shift-click another to apply the clicked day's new state to the inclusive interval, selecting or deselecting days. The Shift hint disappears after a successful range selection and returns when the hours dialog is reopened; the equivalent venue-selection hint resets on a new editing screen. A valid partial time is completed when the field loses focus. A closing time earlier than or equal to opening is on the next day; equal times represent a 24-hour interval. Use **Fechar** to close specific days without changing the others. **Aberto 24/7** is available in both modes and replaces the whole proposal, including named segments; unchecking restores the previous proposal. Conflicting controls are disabled while it is checked, and replacing different schedules or existing labels requires confirmation.

Configured start days replace their regular intervals and retain other days; adding only named segments preserves that day's regular intervals. Overnight intervals belong to their starting day. Named segments use `day,start,end,label` (for example, `7,1400,2000,Lojas`) and remain in the row field and modal proposal when other intervals are changed, except when explicitly closing/removing that day or selecting 24/7. Removing every interval in the modal sends `hours=:` to the v2 propose-edit endpoint; successful removal was confirmed in the venue edit history and a subsequent `/hours` response of `{}`. Venues with confirmed empty hours do not trigger the replacement warning. If hours exist but cannot be interpreted, full replacement requires confirmation; a missing hours field remains unknown and triggers the `/hours` lookup when available. Paste API segments such as `1,0800,2200;2,0800,2200`, or Portuguese and English groups such as `Seg-Sáb 10h30–14h30 | 19h–23h`, `seg a sex 10h-23h, sáb e dom 12h-02h` and `M-F 10:00 am - 11:00 pm, Sat to Sun 12 pm - 2 am`. Separate intervals with a comma, semicolon, vertical bar or newline. Times without any days apply every day; later intervals without days inherit the previous day group. Invalid or ambiguous text is rejected without changing the proposal. Exported CSV includes `hours` when selected; the CSV editor also imports and submits that column without local validation.

### Current Capabilities (v3.5.2)
- 🔐 **OAuth2 Authentication** with automatic token refresh
- 📊 **Session Status Bar** with real-time monitoring
- 🧹 **Cache Management** with automatic cleanup
- 📱 **Responsive Design** for mobile and desktop
- 🐳 **Docker Support** for easy development
- 🔧 **Debug Tools** for development and testing

For the complete release history, see [CHANGELOG.md](CHANGELOG.md).

## 🏗️ Architecture

### Modern Stack
- **Backend**: PHP 8.5.14+ with strict typing and PSR-4 autoloading
- **Frontend**: ES6 JavaScript + Dojo Toolkit v1.8.14 (hybrid approach)
- **API**: Foursquare API v2 with OAuth2 authentication
- **Infrastructure**: Docker + Apache 2.4 + Composer

### Project Structure
```
src/
├── Config/        # Modern configuration management
├── Security/      # Session and authentication handling
└── Api/           # API integration classes

js/
├── session-manager.js    # Modern ES6 session handling  
├── 4sq.js               # Core venue manipulation (legacy)
├── fsq-autocomplete.js  # Shared category/parent-place autocomplete and geocoding
└── main.js              # Main interface logic

includes/
└── session-status-bar.php  # Unified status component
```

## 🚀 Quick Start

Two development environment options are available. Both can coexist — but **never run them simultaneously** (port conflict on 80/443).

### 🆕 VS Code Dev Container (Recommended)

Opens the project **inside** the Docker container. PHP IntelliSense, npm, and Apache are pre-configured.
Requires VS Code + **Dev Containers** extension + OrbStack or Docker Desktop.

```bash
# Clone the repository
git clone https://github.com/gavlinski/Foursquare-Mass-Editor-Tools.git
cd Foursquare-Mass-Editor-Tools

# Open in VS Code and run:
# Cmd+Shift+P → "Dev Containers: Reopen in Container"
```

After setup: `https://localhost/4sqmet/` — edits reflect in the browser immediately.

After a PHP image update, run **Dev Containers: Rebuild Container** to use the new runtime.

> 📖 **Full guide**: [docs/DEV_CONTAINER.md](docs/DEV_CONTAINER.md) — step-by-step setup, OrbStack vs Docker Desktop, available scripts, and troubleshooting.

### External Docker (`./dev.sh`)

Manages the container from the host machine terminal.

```bash
# Clone the repository
git clone https://github.com/gavlinski/Foursquare-Mass-Editor-Tools.git
cd Foursquare-Mass-Editor-Tools

# Start container (build + install + run)
./dev.sh run

# Access the application
open https://localhost/4sqmet
```

> **📍 URL Differences by Environment:**
> - **Development**: `https://localhost/4sqmet/` (sub-directory with HTTPS)
> - **Production**: `https://4sq.eliotools.site/` (root domain)
> 
> OAuth Redirect URIs must match:
> - Dev: `https://localhost/4sqmet/index.php`
> - Prod: `https://4sq.eliotools.site/index.php`

### Manual Setup
```bash
# Install dependencies
composer install --no-plugins --no-scripts

# Configure environment
cp .env.example .env
# Edit .env with your Foursquare API credentials

# Start PHP development server
php -S localhost
```

## ⚙️ Configuration

### Environment Variables
Copy `.env.example` to `.env` and fill in your credentials. This is the **single source of truth** for configuration.

```bash
cp .env.example .env
```

Required variables in `.env`:
```bash
# Foursquare API
FOURSQUARE_CLIENT_KEY="your_client_id"
FOURSQUARE_CLIENT_SECRET="your_client_secret"  
FOURSQUARE_REDIRECT_URI="https://localhost/4sqmet/index.php"

# Google Maps API
GOOGLE_MAPS_API_KEY="your_google_maps_key"
GOOGLE_MAPS_MAP_ID="your_map_id"

# App Settings
APP_ENV="development"
APP_DEBUG="true"

# Dojo Loading Strategy
DOJO_SOURCE="cdn"
DOJO_FORCE_FALLBACK="false"
```

### Foursquare API Setup
1. Create an app at [Foursquare Developers](https://developer.foursquare.com/)
2. Get your Client ID and Client Secret
3. Set redirect URI to your application URL
4. Configure environment variables

## 🔒 Requirements

### For Use
1. Foursquare user account (superuser recommended)
2. Modern web browser (Chrome 90+, Firefox 88+, Safari 14+, Edge 90+)
3. Allow application access to your Foursquare account

### For Development
- PHP 8.5.14+
- Composer 2.11.3+
- Docker (optional but recommended)
- Git

## 🌍 Language Support

The interface is primarily in **Brazilian Portuguese**. For English users:
- Use your browser's translation feature
- The interface is intuitive and well-understood by English speakers
- Consider contributing English translations!

## 🛡️ Security & Best Practices

- 🔐 OAuth2 with secure token management
- 🍪 HTTPOnly and Secure cookies
- 🛡️ CSRF protection
- ✅ Input validation and sanitization
- 🔄 Automatic session regeneration
- 📝 Comprehensive error logging

## 🧪 Development & Testing

### Debug Tools
```bash
# Create test session
curl -k "https://localhost/debug/session_test_manager.php?action=create"

# Validate current session
curl -k "https://localhost/debug/debug_session.php?mode=validate"

# Clear cache
curl -k -X POST https://localhost/clear_cache.php
```

### Testing Interface
Access `debug/test_session_debug.html` for interactive session testing.

For Dojo source/fallback diagnostics, use `debug/test_dojo_cdn.php`.

## 📝 Migration Notes

This version continues the **hybrid modernization** while maintaining backward compatibility in core workflows. See [docs/migration/MIGRATION.md](docs/migration/MIGRATION.md) for detailed migration information.

### Breaking Changes
- Minimum PHP version: 8.5.14+
- Updated Composer dependencies
- New environment variable configuration

### New Features
- Session status monitoring
- Enhanced error handling
- Responsive design
- Docker development environment

## 🤝 Contributing

Contributions are always welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes with tests
4. Submit a pull request

### Development Guidelines
- Follow PSR-4 autoloading standards
- Use strict typing for new PHP code
- Write comprehensive tests
- Update documentation

### For AI coding agents
This repo follows the open [AGENTS.md](AGENTS.md) convention. Start there for project overview, dev environment, build/test commands, and security considerations. Copilot/VS Code-specific wiring lives in [.github/copilot-instructions.md](.github/copilot-instructions.md), with deeper task-specific knowledge in [.github/skills/](.github/skills/) and path-scoped coding conventions in [.github/instructions/](.github/instructions/).

- Modern session management system

## 🔧 Testing and Debugging

### Debug Tools (debug/ folder)

The project includes consolidated testing tools for development:

- **`test_session_debug.html`** - Interactive web interface for session testing
- **`session_test_manager.php`** - Consolidated session management API
  - Create/destroy test sessions
  - Multiple output formats (JSON/simple)
  - Usage: `?action=create|destroy|status&format=json|simple`
- **`debug_session.php`** - Session validation and debug information
  - Validate current sessions
  - Simulate complete sessions
  - Full debug mode with server info
  - Usage: `?mode=validate|simulate|debug`
- **`css_test_interface.php`** - CSS and styling test interface
- **`legacy_session_creator.php`** - Legacy session creation script

### Quick Testing Commands

```bash
# Access debug interface
open https://localhost/debug/test_session_debug.html

# Test session creation via API
curl -k "https://localhost/debug/session_test_manager.php?action=create"

# Validate current session
curl -k "https://localhost/debug/debug_session.php?mode=validate"

# Get full debug info
curl -k "https://localhost/debug/debug_session.php?mode=debug"
```

### Migration Status

The original migration from PHP 5.4 to PHP 8.1 is complete; the application runtime now requires PHP 8.5.14 or newer. Google Maps modernization and broader PSR-4 migration continue as separate work.

**Completed**:

- ✅ Modern Google Maps integration (`js/modern-google-maps.js`)
- ✅ Consolidated debug tools
- ✅ Docker containerization
- ✅ Session management modernization

**In Progress**:

- 🔄 Complete Google Maps legacy code removal
- 🔄 Full PSR-4 code migration
- 🔄 Comprehensive testing coverage

**Testing Recommendations**:

1. Use debug tools before making changes
2. Test session functionality after code modifications
3. Verify Google Maps integration works correctly
4. Check both local and containerized environments

## 📄 License

This project is licensed under the [GNU General Public License v3.0](LICENSE.txt).

## 🙏 Acknowledgments

- Foursquare Labs, Inc. for their excellent API
- Dojo Toolkit community
- PHP community for modern language features
- All contributors and users

---

**⚠️ Important**: User abuses will not be tolerated. Please use this tool responsibly and follow Foursquare's terms of service.

**🌟 Star this repository** if you find it useful!

---

*Built with ❤️ by [Elio Gavlinski](https://github.com/gavlinski)*

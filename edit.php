<?php

declare(strict_types=1);

/**
 * List Venues Editor
 *
 * Edição de venues a partir dos campos e dados recebidos do load.php
 *
 * @category   Foursquare
 * @package    Foursquare-Mass-Editor-Tools
 * @author     Elio Gavlinski <gavlinski@gmail.com>
 * @copyright  Copyleft (c) 2011-2026
 * @version    3.5.2
 * @link       https://github.com/gavlinski/Foursquare-Mass-Editor-Tools/blob/master/edit.php
 * @since      File available since Release 0.5
 * @license    GPLv3 <http://www.gnu.org/licenses/gpl.txt>
 */

// Headers anti-cache para desenvolvimento
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

// Analytics interno (privacy-friendly)
require_once __DIR__ . '/analytics.php';

// Autoloader
require_once __DIR__ . '/vendor/autoload.php';

use ElioTools\Security\SessionManager;

$sessionManager = new SessionManager();
$sessionManager->start();
$oauthToken = $sessionManager->getAccessToken();
$userData = $sessionManager->get('user_data');
$superuserLevel = is_array($userData) && isset($userData['superuser']) ? (int) $userData['superuser'] : null;

if ($oauthToken && ($sessionManager->get('file') != null)) {
    $file = $sessionManager->get('file');
    $venuesIds = $sessionManager->get('venuesIds');
    $campos = $sessionManager->get('campos');
    $editChains = is_array($campos) && in_array('redes', $campos);
    $editHours = is_array($campos) && in_array('horas', $campos);
    if ($sessionManager->has('venues')) {
        $sessionManager->remove('venues');
    }
} else {
    header('Location: index.php');
    exit();
}

// Set client key and secret
include 'includes/app_credentials.php';
include_once 'includes/asset_helper.php';
?>
<!doctype html>
<html lang="pt-BR">
<head>
<title>Elio Tools - Editor de Venues</title>
<meta charset="utf-8">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache">
<meta http-equiv="Expires" content="0">
<link rel="shortcut icon" href="favicon.ico" type="image/x-icon">
<?php dojo_theme('tundra'); ?>
<link rel="stylesheet" type="text/css" href="estilo.css?v=<?php echo time(); ?>">
<link rel="stylesheet" type="text/css" href="includes/session-status-bar-variants.css?v=<?php echo time(); ?>">
<style>
/* Loading Overlay - Inline para carregamento imediato */
#app-loading-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    z-index: 99999;
    opacity: 1;
    transition: opacity 0.5s ease-out;
}

#app-loading-overlay.fade-out {
    opacity: 0;
    pointer-events: none;
}

.loading-spinner {
    width: 60px;
    height: 60px;
    border: 4px solid rgba(255, 255, 255, 0.3);
    border-top-color: #fff;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
}

@keyframes spin {
    to { transform: rotate(360deg); }
}

.loading-text {
    color: white;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif;
    font-size: 18px;
    font-weight: 500;
    margin-top: 20px;
    text-align: center;
}

.loading-subtext {
    color: rgba(255, 255, 255, 0.8);
    font-family: "Inter", -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif;
    font-size: 14px;
    margin-top: 8px;
}

.loading-progress {
    width: 200px;
    height: 4px;
    background: rgba(255, 255, 255, 0.3);
    border-radius: 2px;
    margin-top: 16px;
    overflow: hidden;
}

.loading-progress-bar {
    height: 100%;
    background: white;
    width: 0%;
    animation: progress 2s ease-in-out infinite;
}

@keyframes progress {
    0% { width: 0%; }
    50% { width: 70%; }
    100% { width: 100%; }
}

/* Oculta o conteúdo principal até o Dojo terminar */
body.loading header,
body.loading article,
body.loading #listContainer {
    visibility: hidden;
}

#listContainer {
    margin-bottom: 0;
}
</style>
<?php dojo_script(['parseOnLoad' => true]); ?>
<?php script_versioned('js/session-manager.js'); ?>
<script>
window.appBootstrap = window.appBootstrap || {};
window.appBootstrap.oauthToken = <?php echo json_encode($oauthToken, JSON_UNESCAPED_SLASHES); ?>;
window.appBootstrap.editChains = <?php echo $editChains ? 'true' : 'false'; ?>;
window.appBootstrap.editHours = <?php echo $editHours ? 'true' : 'false'; ?>;
window.appBootstrap.superuserLevel = <?php echo json_encode($superuserLevel); ?>;
</script>
<script src="js/google-maps-config.php?v=5.0.1" defer></script>
<?php script_versioned('js/google-maps.js', ['defer' => 'defer']); ?>
<?php script_versioned('js/fsq-autocomplete.js'); ?>
<?php script_versioned('js/field-width-fit.js'); ?>
<?php script_versioned('js/4sq.js', ['defer' => 'defer']); ?>
</head>
<body class="tundra loading venue-edit-page">

<!-- Loading Overlay -->
<div id="app-loading-overlay">
    <div class="loading-spinner"></div>
    <div class="loading-text">Carregando Editor</div>
    <div class="loading-subtext">Preparando <?php echo count($file); ?> locais...</div>
    <div class="loading-progress">
        <div class="loading-progress-bar"></div>
    </div>
</div>

<?php include 'includes/session-status-bar.php'; ?>

<header style="margin-top: 5px">
	<h2>Editar locais</h2>
</header>

<article>
	<p>Antes de salvar suas propostas de altera&ccedil;&otilde;es, certifique-se de ler nosso <a id="guia" href="javascript:showDialogGuia()">guia de estilo</a> e as <a id="best-practices" href="https://docs.foursquare.com/data-products/docs/placemaker-best-practices" target="_blank">melhores pr&aacute;ticas</a>.</p>
</article>
<article>
	<div id="mapa"></div>
</article>
<article>
<?php
$venueCount = count($file);
$venueNumberWidth = $venueCount < 10 ? 16 : ($venueCount < 100 ? 26 : 36);
?>
<div id="listContainer" style="--venue-number-width: <?php echo $venueNumberWidth; ?>px;">
<?php
$totalCampos = 0;

// Campos disponíveis para edição
$camposDisponiveis = [
    'nome' => 'editName',
    'endereco' => 'editAddress', 
    'ruatransversal' => 'editCross',
    'bairro' => 'editNeighborhood',
    'cidade' => 'editCity',
    'estado' => 'editState',
    'codigopostal' => 'editZip',
    'dentro' => 'editParentId',
    'telefone' => 'editPhone',
    'sitedaweb' => 'editUrl',
    'twitter' => 'editTwitter',
    'facebook' => 'editFacebook',
    'instagram' => 'editInstagram',
    'latlng' => 'editLatLng',
    'descricao' => 'editDescription',
    'menu' => 'editMenu',
    'redes' => 'editChains',
    'horas' => 'editHours'
];

// Inicializa todas as variáveis como false
foreach ($camposDisponiveis as $variavel) {
    $$variavel = false;
}

// Compatibilidade com nomes antigos das variáveis
$editVenuell = false;  // Alias para editLatLng
$editDesc = false;     // Alias para editDescription

// Define quais campos serão editados baseado na seleção
if ($campos !== null) {
    foreach ($camposDisponiveis as $campo => $variavel) {
        if (in_array($campo, $campos)) {
            $$variavel = true;
            if ($campo !== 'redes') {
                $totalCampos++;
            }
            
            // Atualiza aliases para compatibilidade
            if ($campo === 'latlng') {
                $editVenuell = true;
            }
            if ($campo === 'descricao') {
                $editDesc = true;
            }
        }
    }
} else {
    // Se não há campos específicos definidos, todos ficam false (já inicializados acima)
}

$ajusteInput = 13 - $totalCampos;

/**
 * Renderiza um campo de input baseado no tipo
 * Compatível 100% com o código inline original
 */
function renderizarCampo(string $tipo, string $name, array $config, int $ajusteInput, int $indice): string 
{
    if ($tipo === 'hidden') {
        return '<input type="hidden" name="' . htmlspecialchars($name) . '">' . chr(10);
    }
    
    $width = $config['width'] + $ajusteInput;
    $maxlength = array_key_exists('maxlength', $config) ? $config['maxlength'] : 256;
    $placeholder = htmlspecialchars($config['placeholder']);
    $namePtbr = htmlspecialchars($config['name_ptbr']);

    // A largura atual vira a base e o peso de crescimento; min/max protegem campos especiais
    $grow = $config['grow'] ?? $width;
    $min = $config['min'] ?? (round($width * 0.6, 2) . 'em');
    $flex = $grow > 0 ? $grow . ' 1 ' . $width . 'em' : '0 0 ' . $width . 'em';
    $maxStyle = isset($config['max']) ? ' max-width: ' . $config['max'] . ';' : '';

    $estilo = 'flex: ' . $flex . '; min-width: ' . $min . ';' . $maxStyle . ' margin-left: 5px;';
    $campoHoras = $name === 'hours';
    $input = '<input type="text" dojoType="dijit.form.TextBox" name="' . htmlspecialchars($name) . '" ' .
           ($maxlength !== null ? 'maxlength="' . $maxlength . '" ' : '') . 'value="" placeHolder="' . $placeholder . '" ' .
           'style="' . ($campoHoras ? 'width: 100%; min-width: 0; box-sizing: border-box;' : $estilo) . '" ' .
           'onchange="verificarAlteracao(this, ' . $indice . ')" ' .
           'data-name-ptbr="' . $namePtbr . '">' . chr(10);
    if (!$campoHoras) {
        return $input;
    }

    return '<span class="hours-field" style="' . $estilo . '">' . $input .
           '<a href="#" id="hoursShortcut' . $indice . '" role="button" class="hours-field-shortcut" aria-label="Editar horas do local ' . ($indice + 1) . '" aria-controls="dlg_hours">' .
           '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></svg>' .
           '</a></span>' . chr(10);
}

// Configuração dos campos
$configCampos = [
    'name' => ['width' => 11, 'maxlength' => 256, 'placeholder' => 'Nome', 'name_ptbr' => 'Nome'],
    'address' => ['width' => 11, 'maxlength' => 128, 'placeholder' => 'Endereço', 'name_ptbr' => 'Endereço'],
    'crossStreet' => ['width' => 9, 'maxlength' => 128, 'placeholder' => 'Rua transversal', 'name_ptbr' => 'Rua transversal'],
    'neighborhood' => ['width' => 9, 'maxlength' => 128, 'placeholder' => 'Bairro', 'name_ptbr' => 'Bairro'],
    'city' => ['width' => 7, 'maxlength' => 31, 'placeholder' => 'Cidade', 'name_ptbr' => 'Cidade'],
    'state' => ['width' => 2.5, 'grow' => 0, 'maxlength' => 30, 'placeholder' => 'UF', 'name_ptbr' => 'UF'],
    'zip' => ['width' => 6, 'grow' => 2, 'max' => '12em', 'maxlength' => 13, 'placeholder' => 'Código postal', 'name_ptbr' => 'Código postal'],
    'parentId' => ['width' => 14, 'min' => 'var(--fit-min-parentId, 17em)', 'maxlength' => 200, 'placeholder' => 'Dentro (nome, ID ou link)', 'name_ptbr' => 'Dentro'],
    'phone' => ['width' => 7, 'grow' => 3, 'max' => '14em', 'maxlength' => 21, 'placeholder' => 'Telefone', 'name_ptbr' => 'Telefone'],
    'url' => ['width' => 8, 'maxlength' => 256, 'placeholder' => 'Website', 'name_ptbr' => 'Website'],
    'twitter' => ['width' => 7, 'max' => '18em', 'maxlength' => 51, 'placeholder' => 'Twitter', 'name_ptbr' => 'Twitter'],
    'facebook' => ['width' => 7, 'max' => '18em', 'maxlength' => 51, 'placeholder' => 'Facebook', 'name_ptbr' => 'Facebook'],
    'instagram' => ['width' => 7, 'max' => '18em', 'maxlength' => 51, 'placeholder' => 'Instagram', 'name_ptbr' => 'Instagram'],
    'venuell' => ['width' => 7, 'min' => 'var(--fit-min-venuell, 12em)', 'max' => '16em', 'maxlength' => 402, 'placeholder' => 'Lat/Long', 'name_ptbr' => 'Lat/Long'],
    'description' => ['width' => 7, 'maxlength' => 300, 'placeholder' => 'Descrição', 'name_ptbr' => 'Descrição'],
    'menu' => ['width' => 7, 'maxlength' => 256, 'placeholder' => 'Menu', 'name_ptbr' => 'Menu'],
    'hours' => ['width' => 28, 'min' => '14em', 'max' => '48em', 'maxlength' => null, 'placeholder' => 'Horas', 'name_ptbr' => 'Horas']
];

$i = 0;

foreach ($file as $f) {
    $i++;

    if (isset($venuesIds[$i - 1])) {
        echo '<section id="linha' . ($i - 1) . '" class="row">' . "\n";
        echo '<form name="form' . $i . '" accept-charset="utf-8" encType="multipart/form-data" method="post">' . "\n";

        $venue = $venuesIds[$i - 1];
        echo '<div class="selectbox"><input id="selecao' . ($i - 1) . '" name="selecao" data-dojo-type="dijit/form/CheckBox" value="' . ($i - 1) . '" onChange="atualizarItensMenuMais(this.value)"></div>' . "\n";

        $venueLink = 'https://app.foursquare.com/v/' . rawurlencode((string) $venue);
        if ($client_key !== '') {
            $venueLink .= '?ref=' . rawurlencode($client_key);
        }
        echo '<input type="hidden" name="venue" value="' . htmlspecialchars((string) $venue, ENT_QUOTES, 'UTF-8') . '">';
        echo '<span id="info' . ($i - 1) . '"><a id="venLnk' . ($i - 1) . '" href="' . htmlspecialchars($venueLink, ENT_QUOTES, 'UTF-8') . '" target="_blank" style="margin-left: 5px; margin-right: 5px; vertical-align: -1px;">';
        
        // Formatação do número baseado na quantidade total
        if ($venueCount < 10) {
            echo $i;
        } else if ($venueCount < 100) {
            echo str_pad((string)$i, 2, "0", STR_PAD_LEFT);
        } else {
            echo str_pad((string)$i, 3, "0", STR_PAD_LEFT);
        }
        echo '</a></span>' . "\n";

        echo '<span id="icone' . ($i - 1) . '"><img id="catImg' . $i . '" src="https://app.foursquare.com/img/categories_v2/none_bg_32.png" style="height: 22px; width: 22px; margin-left: 0px"></span>' . "\n";
        if ($editChains) {
            echo '<span id="chainIcone' . ($i - 1) . '" style="margin-left: 3px;"><img id="chainImg' . $i . '" src="https://app.foursquare.com/img/categories_v2/none_bg_32.png" style="height: 22px; width: 22px; margin-left: 0px" alt="Rede"></span>' . "\n";
        } else {
            echo '<span id="chainIcone' . ($i - 1) . '" style="display: none;"><img id="chainImg' . $i . '" src="https://app.foursquare.com/img/categories_v2/none_bg_32.png" style="height: 22px; width: 22px; margin-left: 0px" alt="Rede"></span>' . "\n";
        }

        // Renderização dos campos usando a nova abordagem
        echo $editName ? renderizarCampo('text', 'name', $configCampos['name'], $ajusteInput, $i - 1) : renderizarCampo('hidden', 'name', [], 0, $i - 1);

        if ($editAddress) {
            echo renderizarCampo('text', 'address', $configCampos['address'], $ajusteInput, $i - 1);
        }

        if ($editCross) {
            echo renderizarCampo('text', 'crossStreet', $configCampos['crossStreet'], $ajusteInput, $i - 1);
        }

        if ($editNeighborhood) {
            echo renderizarCampo('text', 'neighborhood', $configCampos['neighborhood'], $ajusteInput, $i - 1);
        }

        if ($editCity) {
            echo renderizarCampo('text', 'city', $configCampos['city'], $ajusteInput, $i - 1);
        }

        if ($editState) {
            echo renderizarCampo('text', 'state', $configCampos['state'], 0, $i - 1); // Sem ajuste para estado
        }

        if ($editZip) {
            echo renderizarCampo('text', 'zip', $configCampos['zip'], 0, $i - 1);
        }

        if ($editParentId) {
            echo renderizarCampo('text', 'parentId', $configCampos['parentId'], 0, $i - 1);
        }

        if ($editPhone) {
            echo renderizarCampo('text', 'phone', $configCampos['phone'], 0, $i - 1);
        }

        if ($editUrl) {
            echo renderizarCampo('text', 'url', $configCampos['url'], $ajusteInput, $i - 1);
        }

        if ($editTwitter) {
            echo renderizarCampo('text', 'twitter', $configCampos['twitter'], $ajusteInput, $i - 1);
        }

        if ($editFacebook) {
            echo renderizarCampo('text', 'facebook', $configCampos['facebook'], $ajusteInput, $i - 1);
        }

        if ($editInstagram) {
            echo renderizarCampo('text', 'instagram', $configCampos['instagram'], $ajusteInput, $i - 1);
        }

        if ($editVenuell) {
            echo renderizarCampo('text', 'venuell', $configCampos['venuell'], $ajusteInput, $i - 1);
        } else {
            echo renderizarCampo('hidden', 'venuell', [], 0, $i - 1);
        }

        if ($editDesc) {
            echo renderizarCampo('text', 'description', $configCampos['description'], $ajusteInput, $i - 1);
        }

        if ($editMenu) {
            echo renderizarCampo('text', 'menu', $configCampos['menu'], $ajusteInput, $i - 1);
        }
        if ($editHours) {
            echo renderizarCampo('text', 'hours', $configCampos['hours'], 0, $i - 1);
        }
		
		echo '<input type="hidden" id="cid', $i - 1, '" name="categoryId"><input type="hidden" id="cna', $i - 1, '" name="categoryName"><input type="hidden" id="cic', $i - 1, '" name="categoryIcon"><input type="hidden" id="chid', $i - 1, '" name="venueChainId"><input type="hidden" id="chna', $i - 1, '" name="venueChainName"><input type="hidden" id="chic', $i - 1, '" name="venueChainLogo"><input type="hidden" id="vdt', $i - 1, '" name="createdAt"><input type="hidden" id="vcc', $i - 1, '" name="checkinsCount"><input type="hidden" id="vuc', $i - 1, '" name="usersCount"><input type="hidden" id="vtc', $i - 1, '" name="tipCount"><input type="hidden" id="vpc', $i - 1, '" name="photosCount"><input type="hidden" id="vhc', $i - 1, '" name="likesCount"><input type="hidden" id="vlc', $i - 1, '" name="listedCount"><input type="hidden" id="vic', $i - 1, '" name="isClosed"><input type="hidden" id="vip', $i - 1, '" name="isPrivate"><input type="hidden" id="vid', $i - 1, '" name="isDeleted"><input type="hidden" id="vrf', $i - 1, '" name="verified">', chr(10);
		echo '<span id="result', $i - 1, '"></span>', chr(10), '</form>', chr(10), '</section>', chr(10);
	}
}
?>
</div>
<div id="fixedtray-slot">
	<div id="fixedtray">
        <button id="saveButton" dojoType="dijit.form.Button" type="submit" name="saveButton" onclick="javascript:showDialogComment(this.name)" style="display: inline-block;" disabled>Salvar</button>
        <button id="reloadButton" dojoType="dijit.form.Button" type="button" onclick="recarregarDadosVenues()" name="reloadButton" style="display: inline-block;" disabled>Recarregar</button>
        <button id="backButton" dojoType="dijit.form.Button" type="button" onclick="location.href='main.php'" name="backButton" style="display: inline-block;">Voltar</button>
		<div id="dropdownButtonContainer" style="display: inline-block"></div>
	</div>
</div>
</article>
<!-- Janela de Edicao das Categorias -->
<div data-dojo-type="dijit.Dialog" id="dlg_cats" class="category-editor-dialog" data-dojo-props='title:"Categorias"' style="display:none; width: 440px; max-width: calc(100vw - 24px);">
    <div class="dijitDialogPaneContentArea category-editor-content">
        <div id="catsContainer" class="category-selection-area"></div>
        <div id="treeContainer"></div>
        <div class="category-search-section">
            <label for="categorySearchInput" class="category-search-label">Buscar categoria:</label>
            <input type="text" id="categorySearchInput" dojoType="dijit.form.TextBox" autocomplete="off" placeHolder="Digite para buscar uma categoria..." style="width: 100%; box-sizing: border-box;">
            <div id="categorySearchResults" class="chain-search-results visual-results-list" style="display: none;"></div>
            <div id="categorySearchStatus" class="category-search-status" role="status" aria-live="polite"></div>
        </div>
	<span class="checkbox">
        <div class="editAllCheckbox category-editor-edit-all">
			<input id="editAllCheckbox" name="editAllCheckbox" dojoType="dijit.form.CheckBox" value="editAllCategories">
				<label for="editAllCheckbox">
					Aplicar categoria(s) a todos os locais
				</label>
		</div>
	</span>
    <span class="category-editor-actions">
		<button id="saveCatsButton" dojoType="dijit.form.Button" type="button" onclick="salvarCategorias()" name="saveCatsButton" style="margin: 0;">OK</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_cats').hide(); }" style="margin: 0 0.2em;">Cancelar</button>
	</span>
    <div id="venueIndex" class="dialog-state"></div><div id="catsIds" class="dialog-state"></div><div id="catsIcones" class="dialog-state"></div>
    </div>
</div>
<!-- Janela de Edicao das Redes -->
<div data-dojo-type="dijit.Dialog" id="dlg_chains" data-dojo-props='title:"Redes"' style="display:none; width: 440px; max-width: calc(100vw - 24px);">
    <div class="dijitDialogPaneContentArea chain-editor-content">
        <div id="chainsContainer" class="chain-selection-area"></div>
        <div class="chain-search-section">
            <label for="inputChainSearch" class="chain-search-label">Buscar rede ou digitar ID:</label>
            <input type="text" id="inputChainSearch" dojoType="dijit.form.TextBox" style="width: 100%; box-sizing: border-box;" placeHolder="Ex.: Cacau Show, Starbucks ou ID...">
		</div>
        <div id="chainsResultsContainer" class="chain-search-results visual-results-list"></div>
        <div id="chainSearchStatus" class="chain-search-status" role="status" aria-live="polite"></div>
        <div class="editAllCheckbox chain-editor-edit-all">
			<input id="editAllChainsCheckbox" name="editAllChainsCheckbox" dojoType="dijit.form.CheckBox" value="editAllChains">
			<label for="editAllChainsCheckbox">
				Aplicar rede(s) a todos os locais
			</label>
		</div>
	</div>
    <span class="chain-editor-actions">
		<button id="saveChainsButton" data-dojo-type="dijit.form.Button" type="button" onclick="salvarRedes()" style="margin: 0">OK</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_chains').hide(); }" style="margin: 0 0.2em;">Cancelar</button>
	</span>
    <div id="venueChainIndex" class="dialog-state"></div><div id="chainsIds" class="dialog-state"></div><div id="chainsLogos" class="dialog-state"></div>
</div>
<!-- Janela de edição dos horários -->
<!-- Modelos do Dijit com ajustes inline limitados aos controles de horários. -->
<script type="text/html" id="hoursComboTemplate">
    <table class="dijit dijitReset dijitInline dijitLeft" cellspacing="0" cellpadding="0" role="presentation">
        <tbody role="presentation"><tr role="presentation">
            <td class="dijitReset dijitStretch dijitButtonNode" data-dojo-attach-point="buttonNode" data-dojo-attach-event="ondijitclick:_onClick,onkeypress:_onButtonKeyPress">
                <div id="${id}_button" class="dijitReset dijitButtonContents" data-dojo-attach-point="titleNode" role="button" aria-labelledby="${id}_label">
                    <div class="dijitReset dijitInline dijitIcon" data-dojo-attach-point="iconNode" role="presentation"></div>
                    <div class="dijitReset dijitInline dijitButtonText" id="${id}_label" data-dojo-attach-point="containerNode" role="presentation"></div>
                </div>
            </td>
            <td id="${id}_arrow" class="dijitReset dijitRight dijitButtonNode dijitArrowButton" data-dojo-attach-point="_popupStateNode,focusNode,_buttonNode" data-dojo-attach-event="onkeypress:_onArrowKeyPress" title="${optionsTitle}" role="button" aria-haspopup="true" style="padding-right:2px;">
                <div class="dijitReset dijitArrowButtonInner" role="presentation"></div>
                <div class="dijitReset dijitArrowButtonChar" role="presentation">&#9660;</div>
            </td>
            <td style="display:none !important;"><input ${!nameAttrSetting} type="${type}" value="${value}" data-dojo-attach-point="valueNode" aria-hidden="true"></td>
        </tr></tbody>
    </table>
</script>
<script type="text/html" id="hoursMenuItemTemplate">
    <tr class="dijitReset dijitMenuItem" data-dojo-attach-point="focusNode" role="menuitem" tabindex="-1">
        <td class="dijitReset dijitMenuItemIconCell" role="presentation" style="display:none;">
            <img src="${_blankGif}" alt="" class="dijitIcon dijitMenuItemIcon" data-dojo-attach-point="iconNode" style="display:none;">
        </td>
        <td class="dijitReset dijitMenuItemLabel" colspan="2" data-dojo-attach-point="containerNode" style="padding:4px 4px 4px 6px !important;"></td>
        <td class="dijitReset dijitMenuItemAccelKey" style="display:none;" data-dojo-attach-point="accelKeyNode"></td>
        <td class="dijitReset dijitMenuArrowCell" role="presentation">
            <div data-dojo-attach-point="arrowWrapper" style="visibility:hidden;">
                <img src="${_blankGif}" alt="" class="dijitMenuExpand"><span class="dijitMenuExpandA11y">+</span>
            </div>
        </td>
    </tr>
</script>
<div data-dojo-type="dijit.Dialog" id="dlg_hours" data-dojo-props='title:"Horas"' style="display:none; width: 373px; max-width: calc(100vw - 24px);">
    <div class="dijitDialogPaneContentArea">
        <div id="hoursContainer" aria-label="Horários configurados"></div>
        <div id="hoursEditor" class="hours-editor">
            <div id="hoursEditTab">
                <div class="hours-editor-days" role="group" aria-label="Dias de início">
                    <button type="button" data-hours-day="1" aria-pressed="false">Seg</button>
                    <button type="button" data-hours-day="2" aria-pressed="false">Ter</button>
                    <button type="button" data-hours-day="3" aria-pressed="false">Qua</button>
                    <button type="button" data-hours-day="4" aria-pressed="false">Qui</button>
                    <button type="button" data-hours-day="5" aria-pressed="false">Sex</button>
                    <button type="button" data-hours-day="6" aria-pressed="false">Sáb</button>
                    <button type="button" data-hours-day="7" aria-pressed="false">Dom</button>
                </div>
                <div class="hours-editor-fields">
                    <div><label for="hoursEditStart" class="chain-search-label">Abre</label>
                        <input id="hoursEditStart" data-dojo-type="dijit.form.TextBox" type="text" inputmode="numeric" autocomplete="off" placeholder="HH:MM" style="width:100%; box-sizing:border-box;"></div>
                    <div><label for="hoursEditEnd" class="chain-search-label">Fecha</label>
                        <input id="hoursEditEnd" data-dojo-type="dijit.form.TextBox" type="text" inputmode="numeric" autocomplete="off" placeholder="HH:MM" style="width:100%; box-sizing:border-box;"></div>
                    <div><label for="hoursEditLabel" class="chain-search-label">Rótulo (opcional)</label>
                        <input id="hoursEditLabel" data-dojo-type="dijit.form.TextBox" type="text" autocomplete="off" placeholder="Ex.: Lojas" style="width:100%; box-sizing:border-box;"></div>
                </div>
            </div>
            <div id="hoursPasteTab" hidden>
                <label for="hoursPasteNew" class="chain-search-label">Colar horários</label>
                <div class="hours-paste-field">
                    <textarea id="hoursPasteNew" data-dojo-type="dijit.form.SimpleTextarea" rows="4" style="display:block; width:100%; box-sizing:border-box; resize:none; height: 64.5px;"></textarea>
                </div>
            </div>
            <div class="hours-editor-actions">
                <span class="hours-editor-always">
                    <input id="hoursEditAlwaysOpen" data-dojo-type="dijit.form.CheckBox" data-dojo-props="onChange:function(value){ alternarHoras24(value); }">
                    <label for="hoursEditAlwaysOpen">Aberto 24/7</label>
                </span>
                <span id="hoursManualActions" class="hours-action-buttons">
                    <div id="hoursEditAdd" data-dojo-type="dijit.form.ComboButton" data-dojo-props="templateString:dojo.byId('hoursComboTemplate').innerHTML, optionsTitle:'Ações de horários', onClick:function(){ adicionarIntervaloHoras(); }" style="margin:0;">
                        <span>Adicionar</span>
                        <!-- Bordas separadas evitam o corte do menu no WebKit com células de ícone ocultas. -->
                        <div data-dojo-type="dijit.Menu" data-dojo-props="autoFocus:true" style="border-collapse:separate; border-spacing:0;">
                            <div id="hoursEditCloseDays" data-dojo-type="dijit.MenuItem" data-dojo-props="templateString:dojo.byId('hoursMenuItemTemplate').innerHTML, onClick:function(){ fecharDiasHoras(); }">Fechar</div>
                            <div data-dojo-type="dijit.MenuItem" data-dojo-props="templateString:dojo.byId('hoursMenuItemTemplate').innerHTML, onClick:function(){ limparRascunhoHoras(); }">Limpar</div>
                            <div data-dojo-type="dijit.MenuSeparator"></div>
                            <div data-dojo-type="dijit.MenuItem" data-dojo-props="templateString:dojo.byId('hoursMenuItemTemplate').innerHTML, onClick:function(){ alternarModoHoras(true); }">Colar</div>
                        </div>
                    </div>
                </span>
                <span id="hoursPasteActions" class="hours-action-buttons" hidden>
                    <div id="hoursPasteNewButton" data-dojo-type="dijit.form.ComboButton" data-dojo-props="templateString:dojo.byId('hoursComboTemplate').innerHTML, optionsTitle:'Ações de horários', onClick:function(){ colarHoras(); }" style="margin:0;">
                        <span>Importar</span>
                        <div data-dojo-type="dijit.Menu" data-dojo-props="autoFocus:true" style="border-collapse:separate; border-spacing:0;">
                            <div data-dojo-type="dijit.MenuItem" data-dojo-props="templateString:dojo.byId('hoursMenuItemTemplate').innerHTML, onClick:function(){ limparRascunhoHoras(); }">Limpar</div>
                            <div data-dojo-type="dijit.MenuSeparator"></div>
                            <div data-dojo-type="dijit.MenuItem" data-dojo-props="templateString:dojo.byId('hoursMenuItemTemplate').innerHTML, onClick:function(){ alternarModoHoras(false); }">Editar</div>
                        </div>
                    </div>
                </span>
            </div>
            <hr class="hours-editor-divider">
            <button id="hoursModeToggle" class="hours-mode-toggle" type="button" aria-controls="hoursEditTab hoursPasteTab" onclick="alternarModoHoras()"></button>
        </div>
        <div id="hoursStatus" class="chain-search-status" role="status" aria-live="polite"></div>
        <div class="editAllCheckbox hours-editor-edit-all">
            <input id="editAllHoursCheckbox" data-dojo-type="dijit.form.CheckBox" data-dojo-props="onChange:function(){ atualizarEscopoHoras(); }">
            <label for="editAllHoursCheckbox">Aplicar horário(s) a todos os locais</label>
        </div>
        <div class="hours-dialog-actions">
            <button id="applyHoursButton" data-dojo-type="dijit.form.Button" type="button" onclick="aplicarHoras()" style="margin:0;">OK</button>
            <button id="cancelHoursButton" data-dojo-type="dijit.form.Button" type="button" onclick="dijit.byId('dlg_hours').hide()" style="margin:0;">Cancelar</button>
        </div>
    </div>
</div>
<!-- Barra de Progresso ao Salvar -->
<div data-dojo-type="dijit.Dialog" id="dlg_save" data-dojo-props='title:"Salvando locais..."'>
	<div dojoType="dijit.ProgressBar" style="width:300px" jsId="jsProgress"
id="saveProgress">
	</div>
</div>
<!-- Modal de Confirmacao ao Recarregar -->
<div data-dojo-type="dijit.Dialog" id="dlg_reload" data-dojo-props="title:'Confirmar Recarregamento'" style="display:none; width: 400px;">
	<div class="dijitDialogPaneContentArea">
		<p id="reloadMessage" style="margin: 10px 0;">Você tem edições não salvas. Recarregar os dados descartará todas as alterações. Deseja realmente continuar?</p>
	</div>
	<div class="dijitDialogPaneActionBar">
		<button data-dojo-type="dijit.form.Button" type="button" id="confirmReloadButton">Recarregar Mesmo Assim</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_reload').hide(); }">Cancelar</button>
	</div>
</div>
<!-- Modal de Confirmacao ao Editar Categorias com Dados Parciais -->
<div data-dojo-type="dijit.Dialog" id="dlg_confirmEditAllCategories" data-dojo-props="title:'Edição Múltipla de Categorias'" style="display:none; width: 450px;">
	<div class="dijitDialogPaneContentArea">
		<div id="confirmEditAllCategoriesMessage"></div>
	</div>
	<div class="dijitDialogPaneActionBar">
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllCategories').hide(); processarEdicaoCategorias(); dijit.byId('dlg_cats').hide(); }">Continuar Mesmo Assim</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllCategories').hide(); dijit.byId('dlg_cats').hide(); var venueOrigemIndex = parseInt(dojo.byId('venueIndex').innerHTML); recarregarDadosVenues(venueOrigemIndex); }">Recarregar Todas</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllCategories').hide(); }">Cancelar</button>
	</div>
</div>
<!-- Modal de Confirmacao ao Editar Redes com Dados Parciais -->
<div data-dojo-type="dijit.Dialog" id="dlg_confirmEditAllChains" data-dojo-props="title:'Edição Múltipla de Redes'" style="display:none; width: 450px;">
    <div class="dijitDialogPaneContentArea">
        <div id="confirmEditAllChainsMessage"></div>
    </div>
    <div class="dijitDialogPaneActionBar">
        <button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllChains').hide(); processarEdicaoRedes(); dijit.byId('dlg_chains').hide(); }">Continuar Mesmo Assim</button>
        <button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllChains').hide(); dijit.byId('dlg_chains').hide(); recarregarDadosVenues(); }">Recarregar Todas</button>
        <button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_confirmEditAllChains').hide(); }">Cancelar</button>
    </div>
</div>
<!-- Janela de Digitacao de Comentario -->
<div id="dlg_comment" data-dojo-type="dijit.Dialog" data-dojo-props="title:'Coment&aacute;rios'" style="display:none; width: 356px;">
	<div class="dijitDialogPaneContentArea">
		<label for="textareaComment" style="display: block; margin-bottom: 4px; font-weight: bold;">Coment&aacute;rios</label>
		<textarea id="textareaComment" name="textareaComment" data-dojo-type="dijit/form/Textarea" maxLength="200" trim="true"></textarea>
	</div>
	<div class="dijitDialogPaneActionBar">
		<button data-dojo-type="dijit.form.Button" type="submit" id="saveCommentButton" data-dojo-props="onClick:function(){ (actionButton == 'saveButton') ? salvarVenues() : sinalizarVenues(actionButton); }">OK</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_comment').onCancel(); }">Cancelar</button>
	</div>
</div>
<!-- Janela de Edicao Multipla -->
<div id="dlg_editField" data-dojo-type="dijit.Dialog" data-dojo-props="title:'Edi&ccedil;&atilde;o M&uacute;ltipla'" style="display:none; width: 300px;">
	<div id="editFieldContainer" class="dijitDialogPaneContentArea">
		<div class="row">
			<span class="label"><label for="selectEditField">Campo:</label></span>
            <select data-dojo-id="selectEditField" name="selectEditField" id="selectEditField" data-dojo-type="dijit/form/Select" style="width: 17em; margin-bottom: 9px" data-dojo-props="onChange:function(){ atualizarValorEdicaoMultipla(this.value); }"></select>
		</div>
		<div class="row">
			<span class="label"><label for="selectEditField">Valor:</label></span>
			<input type="text" id="inputEditField" name="inputEditField1" dojoType="dijit.form.TextBox" trim="true" style="width: 17em"/>
		</div>
        <div id="editFieldStatus" class="bulk-edit-status" role="status" aria-live="polite"></div>
	</div>
	<div class="dijitDialogPaneActionBar">
		<button data-dojo-type="dijit.form.Button" type="submit" id="editFieldOkButton" data-dojo-props="onClick:function(){ editField(dijit.byId('selectEditField').value, dijit.byId('inputEditField').value); }">OK</button>
		<button data-dojo-type="dijit.form.Button" type="button" id="editFieldApplyButton" data-dojo-props="onClick:function(){ editField(dijit.byId('selectEditField').value, dijit.byId('inputEditField').value); }">Aplicar</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_editField').onCancel(); }">Cancelar</button>
	</div>
</div>
<!-- Janela de Selecao por Intervalo -->
<div id="dlg_selectRange" data-dojo-type="dijit.Dialog" data-dojo-props="title:'Selecionar intervalo de locais'" style="display:none; width: 275px; max-width: calc(100vw - 24px);">
	<div class="dijitDialogPaneContentArea">
		<!-- <p style="margin-top: 0;">Informe o início e o fim do intervalo.</p> -->
		<div style="display: flex; align-items: center; gap: 10px;/* margin: 8px 0; */">
			<label for="selectRangeStart" style="min-width: 40px;">Inicial:</label>
			<input id="selectRangeStart" name="selectRangeStart" data-dojo-type="dijit/form/NumberSpinner" data-dojo-props="constraints:{min:1,max:<?php echo $venueCount; ?>,places:0},smallDelta:1,value:1" style="width: 5.5em; height: 21px;">
		</div>
		<div style="display: flex; align-items: center; gap: 10px; margin: 8px 0;">
			<label for="selectRangeEnd" style="min-width: 40px;">Final:</label>
			<input id="selectRangeEnd" name="selectRangeEnd" data-dojo-type="dijit/form/NumberSpinner" data-dojo-props="constraints:{min:1,max:<?php echo $venueCount; ?>,places:0},smallDelta:1,value:<?php echo $venueCount; ?>" style="width: 5.5em; height: 21px;">
		</div>
		<div id="selectRangeStatus" class="select-range-status" role="status" aria-live="polite"></div>
	</div>
	<div class="dijitDialogPaneActionBar">
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ aplicarSelecaoIntervalo(true); }">Marcar</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ aplicarSelecaoIntervalo(false); }">Desmarcar</button>
		<button data-dojo-type="dijit.form.Button" type="button" data-dojo-props="onClick:function(){ dijit.byId('dlg_selectRange').hide(); }">Cancelar</button>
	</div>
</div>

<script>
// Inicialização do SessionManager para a página de edição
document.addEventListener('DOMContentLoaded', function() {
    console.log('🔧 Inicializando página de edição...');
    
    // Aguarda o SessionManager estar disponível (já integrado com a barra unificada)
    function waitForSessionManager() {
        if (window.sessionManager) {
            console.log('✅ SessionManager encontrado e carregado');
            // O SessionManager já vai se integrar automaticamente com a barra unificada
            setTimeout(() => {
                window.sessionManager.checkSessionStatus();
            }, 500);
        } else {
            console.log('⏳ Aguardando SessionManager...');
            setTimeout(waitForSessionManager, 200);
        }
    }
    
    waitForSessionManager();
    
    // Remove loading overlay após Dojo e venue data carregados
    function removeLoadingOverlay() {
        var overlay = document.getElementById('app-loading-overlay');
        var body = document.body;
        
        if (overlay && !overlay.classList.contains('fade-out')) {
            console.log('✅ Editor pronto - removendo overlay');
            overlay.classList.add('fade-out');
            
            setTimeout(function() {
                if (overlay.parentNode) {
                    overlay.parentNode.removeChild(overlay);
                }
                body.classList.remove('loading');
                console.log('🎨 Interface de edição pronta');
            }, 500);
        }
    }
    
    // Aguarda Dojo + carregamento inicial dos venues
    if (typeof dojo !== 'undefined' && dojo.ready) {
        dojo.ready(function() {
            const fixedTray = document.getElementById('fixedtray');
            const fixedTraySlot = document.getElementById('fixedtray-slot');
            const listContainer = document.getElementById('listContainer');
            const mapContainer = document.getElementById('mapa');

            if (listContainer && mapContainer) {
                const syncMapWidth = function() {
                    mapContainer.style.width = listContainer.getBoundingClientRect().width + 'px';
                };
                if (typeof ResizeObserver !== 'undefined') {
                    new ResizeObserver(syncMapWidth).observe(listContainer);
                }
                window.addEventListener('resize', syncMapWidth);
                syncMapWidth();
            }

            if (fixedTray && fixedTraySlot && listContainer) {
                let trayUpdateScheduled = false;

                function setFixedTrayAnchored(anchored) {
                    fixedTray.classList.toggle('is-in-flow', anchored);
                }

                function updateFixedTrayPosition() {
                    const trayHeight = Math.ceil(fixedTray.getBoundingClientRect().height);
                    fixedTraySlot.style.height = trayHeight + 'px';
                    listContainer.style.setProperty('--fixedtray-height', trayHeight + 'px');

                    if (window.innerWidth <= 768) {
                        setFixedTrayAnchored(false);
                        return;
                    }

                    const rows = listContainer.querySelectorAll('.row');
                    const lastRow = rows[rows.length - 1];

                    if (!lastRow) {
                        setFixedTrayAnchored(true);
                        return;
                    }
                    const listBounds = listContainer.getBoundingClientRect();
                    const lastRowBounds = lastRow.getBoundingClientRect();
                    const availableBottom = window.innerHeight - trayHeight - 8;
                    const lastRowIsVisible = lastRowBounds.top >= listBounds.top - 2
                        && lastRowBounds.bottom <= listBounds.bottom + 2
                        && lastRowBounds.bottom <= availableBottom;

                    setFixedTrayAnchored(lastRowIsVisible);
                }

                function scheduleFixedTrayUpdate() {
                    if (trayUpdateScheduled) {
                        return;
                    }

                    trayUpdateScheduled = true;
                    window.requestAnimationFrame(function() {
                        trayUpdateScheduled = false;
                        updateFixedTrayPosition();
                    });
                }

                window.addEventListener('resize', scheduleFixedTrayUpdate);
                window.addEventListener('scroll', scheduleFixedTrayUpdate, { passive: true });
                listContainer.addEventListener('scroll', scheduleFixedTrayUpdate, { passive: true });
                if (typeof ResizeObserver !== 'undefined') {
                    new ResizeObserver(scheduleFixedTrayUpdate).observe(fixedTray);
                }
                if (document.fonts && document.fonts.ready) {
                    document.fonts.ready.then(scheduleFixedTrayUpdate);
                }
                scheduleFixedTrayUpdate();
            }

            // Aguarda carregamento dos dados dos venues (função do 4sq.js)
            var checkInterval = setInterval(function() {
                // Verifica se os dados foram carregados (ao menos o primeiro venue)
                var firstVenueForm = document.querySelector('form[name="form1"]');
                if (firstVenueForm) {
                    clearInterval(checkInterval);
                    setTimeout(removeLoadingOverlay, 200);
                }
            }, 100);
            
            // Fallback: remove após 15 segundos mesmo sem dados
            setTimeout(function() {
                clearInterval(checkInterval);
                removeLoadingOverlay();
            }, 15000);
        });
    } else {
        // Fallback se Dojo não disponível
        setTimeout(removeLoadingOverlay, 10000);
    }
    
    // Google Maps v3.32+ gerencia redimensionamento automaticamente
    // A largura acompanha a lista; a altura pode ser redimensionada diretamente.
    console.log('✅ Google Maps com redimensionamento automático ativado');
    
    // Debug: Log global para verificar se há erros relacionados à sessão
    window.addEventListener('error', function(e) {
        console.error('❌ Erro na página:', e.error);
        
        // Apenas envia para barra de status se for erro relacionado à sessão
        const sessionRelatedErrors = ['session', 'token', 'auth', 'login', 'logout', 'unauthorized', '401'];
        const isSessionError = sessionRelatedErrors.some(function(keyword) {
            return e.message && e.message.toLowerCase().includes(keyword);
        });
        
        if (isSessionError && window.sessionStatusBarAPI) {
            window.sessionStatusBarAPI.updateStatus('Erro de sessão: ' + e.message, 'error');
        }
    });
});
</script>

</body>
</html>

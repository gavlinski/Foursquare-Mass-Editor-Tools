<?php

/**
 * CSV Venues Editor
 *
 * Edição de venues a partir dos dados recebidos do load_csv.php
 *
 * @category   Foursquare
 * @package    Foursquare-Mass-Editor-Tools
 * @author     Elio Gavlinski <gavlinski@gmail.com>
 * @copyright  Copyleft (c) 2011-2026
 * @version    3.5.0
 * @link       https://github.com/gavlinski/Foursquare-Mass-Editor-Tools/blob/master/edit_csv.php
 * @since      File available since Release 0.3
 * @license    GPLv3 <http://www.gnu.org/licenses/gpl.txt>
 */

// Headers anti-cache para desenvolvimento
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

// Analytics interno (privacy-friendly)
require_once __DIR__ . '/analytics.php';

if (!isset($_SESSION))
	session_start();
if (isset($_SESSION["oauth_token"])) {
	$oauth_token = $_SESSION["oauth_token"];
	// Validate that file data exists in session
	if (!isset($_SESSION["file"]) || !is_array($_SESSION["file"]) || empty($_SESSION["file"])) {
		header('Location: main.php'); /* Redirect browser */
		exit;
	}
	$file = $_SESSION["file"];
} else {
	header('Location: index.php'); /* Redirect browser */
	exit;
}

include_once 'includes/asset_helper.php';
include 'includes/app_credentials.php';
?>
<!doctype html>
<html lang="pt-BR">
<head>
<title>Elio Tools</title>
<meta charset="utf-8">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache">
<meta http-equiv="Expires" content="0">
<link rel="shortcut icon" href="favicon.ico" type="image/x-icon">
<?php dojo_theme('tundra'); ?>
<link rel="stylesheet" type="text/css" href="estilo.css?v=<?php echo time(); ?>">
<link rel="stylesheet" type="text/css" href="includes/session-status-bar-variants.css?v=<?php echo time(); ?>">
<?php dojo_script(['parseOnLoad' => true]); ?>
<?php script_versioned('js/session-manager.js'); ?>
<?php script_versioned('js/fsq-autocomplete.js'); ?>
<?php script_versioned('js/4sq_csv.js'); ?>
</head>
<body class="tundra csv-edit-page">

<?php include 'includes/session-status-bar.php'; ?>
<header>
	<h2>Editar locais</h2>
</header>
<article>
	<p>Antes de salvar suas propostas de altera&ccedil;&otilde;es, certifique-se de ler nosso <a id="guia" href="javascript:showDialogGuia();">guia de estilo</a> e as <a id="best-practices" href="https://docs.foursquare.com/data-products/docs/placemaker-best-practices" target="_blank">melhores pr&aacute;ticas</a>.</p>
</article>
<article>
<div id="listContainer">
<?php
if (array_key_exists("name", $file[0])) {
	$hasName = true;
} else {
	$hasName = false;
}
if (array_key_exists("address", $file[0])) {
	$hasAddress = true;
} else {
	$hasAddress = false;
}
if (array_key_exists("crossStreet", $file[0])) {
	$hasCrossStreet = true;
} else {
	$hasCrossStreet = false;
}
if (array_key_exists("neighborhood", $file[0])) {
	$hasNeighborhood = true;
} else {
	$hasNeighborhood = false;
}
if (array_key_exists("city", $file[0])) {
	$hasCity = true;
} else {
	$hasCity = false;
}
if (array_key_exists("state", $file[0])) {
	$hasState = true;
} else {
	$hasState = false;
}
if (array_key_exists("zip", $file[0])) {
	$hasZip = true;
} else {
	$hasZip = false;
}
if (array_key_exists("parentId", $file[0])) {
	$hasParentId = true;
} else {
	$hasParentId = false;
}
if (array_key_exists("phone", $file[0])) {
	$hasPhone = true;
} else {
	$hasPhone = false;
}
if (array_key_exists("url", $file[0])) {
	$hasUrl = true;
} else {
	$hasUrl = false;
}
if (array_key_exists("twitter", $file[0])) {
	$hasTwitter = true;
} else {
	$hasTwitter = false;
}
if (array_key_exists("facebook", $file[0])) {
	$hasFacebook = true;
} else {
	$hasFacebook = false;
}
if (array_key_exists("instagram", $file[0])) {
	$hasInstagram = true;
} else {
	$hasInstagram = false;
}
if (array_key_exists("venuell", $file[0])) {
	$hasVenuell = true;
} else {
	$hasVenuell = false;
}
if (array_key_exists("description", $file[0])) {
	$hasDescription = true;
} else {
	$hasDescription = false;
}
if (array_key_exists("menu", $file[0])) {
	$hasMenu = true;
} else {
	$hasMenu = false;
}
$hasHours = array_key_exists("hours", $file[0]);
if (array_key_exists("categoryId", $file[0])) {
	$hasCategoryId = true;
} else {
	$hasCategoryId = false;
}
if (array_key_exists("primaryCategoryId", $file[0])) {
	$hasPrimaryCategoryId = true;
} else {
	$hasPrimaryCategoryId = false;
}
if (array_key_exists("addCategoryIds", $file[0])) {
	$hasAddCategoryIds = true;
} else {
	$hasAddCategoryIds = false;
}
if (array_key_exists("removeCategoryIds", $file[0])) {
	$hasRemoveCategoryIds = true;
} else {
	$hasRemoveCategoryIds = false;
}
if (array_key_exists("venueChainId", $file[0])) {
	$hasVenueChainId = true;
} else {
	$hasVenueChainId = false;
}
if (array_key_exists("primaryVenueChainId", $file[0])) {
	$hasPrimaryVenueChainId = true;
} else {
	$hasPrimaryVenueChainId = false;
}
if (array_key_exists("addVenueChainIds", $file[0])) {
	$hasAddVenueChainIds = true;
} else {
	$hasAddVenueChainIds = false;
}
if (array_key_exists("removeVenueChainIds", $file[0])) {
	$hasRemoveVenueChainIds = true;
} else {
	$hasRemoveVenueChainIds = false;
}

$i = 0;

foreach ($file as $f) {
	$i++;

	echo '<section class="row">', chr(10), '<form name="form', $i, '" accept-charset="utf-8" encType="multipart/form-data" method="post">', chr(10);

	$venue = (string) $f['venue'];
	$venueLink = 'https://app.foursquare.com/v/' . rawurlencode($venue);
	if ($client_key !== '') {
		$venueLink .= '?ref=' . rawurlencode($client_key);
	}
	echo '<input type="hidden" name="venue" value="', htmlspecialchars($venue, ENT_QUOTES, 'UTF-8'), '"><a href="', htmlspecialchars($venueLink, ENT_QUOTES, 'UTF-8'), '" target="_blank"';
	if ($hasCategoryId) {
		echo ' style="margin-right: 5px;"';
	}
	echo '>';
	if (count($file) < 10)
		echo $i;
	else if (count($file) < 100)
		echo str_pad($i, 2, "0", STR_PAD_LEFT);
	else
		echo str_pad($i, 3, "0", STR_PAD_LEFT);
	echo '</a>', chr(10);

	if ($hasCategoryId) {
		echo '<span id="icone', $i - 1, '"><img id=catImg', $i - 1, ' src="https://app.foursquare.com/img/categories_v2/none_bg_32.png" style="height: 22px; width: 22px; margin-left: 0px"></span>', chr(10);
	}
	if ($hasVenueChainId) {
		echo '<span id="chainIcone', $i - 1, '"><img id=chainImg', $i - 1, ' src="https://app.foursquare.com/img/categories_v2/none_bg_32.png" style="height: 22px; width: 22px; margin-left: 0px"></span>', chr(10);
	}

	if ($hasName) {
		$name = htmlentities($f['name'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="name" maxlength="256" value="', $name, '" placeHolder="Nome" style="width: 11em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasAddress) {
		$address = htmlentities($f['address'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="address" maxlength="128" value="', $address, '" placeHolder="Endere&ccedil;o" style="width: 11em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasCrossStreet) {
		$crossStreet = htmlentities($f['crossStreet'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="crossStreet" maxlength="128" value="', $crossStreet, '" placeHolder="Rua transversal" style="width: 9em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasNeighborhood) {
		$neighborhood = htmlentities($f['neighborhood'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="neighborhood" maxlength="128" value="', $neighborhood, '" placeHolder="Bairro" style="width: 9em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasCity) {
		$city = htmlentities($f['city'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="city" maxlength="31" value="', $city, '" placeHolder="Cidade" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasState) {
		$state = htmlentities($f['state'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="state" maxlength="30" value="', $state, '" placeHolder="UF" style="width: 2.5em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasZip) {
		$zip = $f['zip'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="zip" maxlength="13" value="', $zip, '" placeHolder="C&oacute;digo postal" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasParentId) {
		$parentId = $f['parentId'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="parentId" maxlength="24" value="', $parentId, '" placeHolder="Dentro" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasPhone) {
		$phone = $f['phone'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="phone" maxlength="21" value="', $phone, '" placeHolder="Telefone" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasUrl) {
		$url = $f['url'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="url" maxlength="256" value="', $url, '" placeHolder="Website" style="width: 8em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasTwitter) {
		$twitter = $f['twitter'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="twitter" maxlength="51" value="', $twitter, '" placeHolder="Twitter" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasFacebook) {
		$facebook = $f['facebook'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="facebook" maxlength="51" value="', $facebook, '" placeHolder="Facebook" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasInstagram) {
		$instagram = $f['instagram'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="instagram" maxlength="51" value="', $instagram, '" placeHolder="Instagram" style="width: 7em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasVenuell) {
		$venuell = $f['venuell'];
		//if (($venuell != '') && ($venuell != ' ')) {
			echo '<input type="text" dojoType="dijit.form.TextBox" name="venuell" maxlength="402" value="', $venuell, '" placeHolder="Lat/Long" style="width: 12em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
		//} else {
			//echo '<input type="text" dojoType="dijit.form.TextBox" name="venuell" placeHolder="Lat/Long" style="width: 9em; margin-left: 5px;" disabled>', chr(10);
		//}
	}

	if ($hasDescription) {
		$description = htmlentities($f['description'], ENT_QUOTES, 'utf-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="description" maxlength="300" value="', $description, '" placeHolder="Descri&ccedil;&atilde;o" style="width: 8em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasMenu) {
		$menu = $f['menu'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="menu" maxlength="256" value="', $menu, '" placeHolder="Menu" style="width: 8em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasCategoryId) {
		$categoryId = $f['categoryId'];
		//if (($categoryId != '') && ($categoryId != ' ')) {
			echo '<input type="text" dojoType="dijit.form.TextBox" name="categoryId" maxlength="75" value="', $categoryId, '" placeHolder="Categoria(s)" style="width: 14em; margin-left: 5px;" readonly>', chr(10);
		//} else {
			//echo '<input type="text" dojoType="dijit.form.TextBox" name="categoryId" placeHolder="Categorias" style="width: 9em; margin-left: 5px;" disabled>', chr(10);
		//}
	}

	if ($hasPrimaryCategoryId) {
		$primaryCategoryId = $f['primaryCategoryId'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="primaryCategoryId" maxlength="24" value="', $primaryCategoryId, '" placeHolder="Categoria Prim&aacute;ria" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasAddCategoryIds) {
		$addCategoryIds = $f['addCategoryIds'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="addCategoryIds" maxlength="75" value="', $addCategoryIds, '" placeHolder="Adicionar Categoria(s)" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasRemoveCategoryIds) {
		$removeCategoryIds = $f['removeCategoryIds'];
		echo '<input type="text" dojoType="dijit.form.TextBox" name="removeCategoryIds" maxlength="75" value="', $removeCategoryIds, '" placeHolder="Remover Categoria(s)" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasVenueChainId) {
		$venueChainId = htmlspecialchars((string) $f['venueChainId'], ENT_QUOTES, 'UTF-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="venueChainId" maxlength="75" value="', $venueChainId, '" placeHolder="Rede(s)" style="width: 14em; margin-left: 5px;" readonly>', chr(10);
	}

	if ($hasPrimaryVenueChainId) {
		$primaryVenueChainId = htmlspecialchars((string) $f['primaryVenueChainId'], ENT_QUOTES, 'UTF-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="primaryVenueChainId" maxlength="24" value="', $primaryVenueChainId, '" placeHolder="Rede Prim&aacute;ria" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasAddVenueChainIds) {
		$addVenueChainIds = htmlspecialchars((string) $f['addVenueChainIds'], ENT_QUOTES, 'UTF-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="addVenueChainIds" maxlength="75" value="', $addVenueChainIds, '" placeHolder="Adicionar Rede(s)" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	if ($hasRemoveVenueChainIds) {
		$removeVenueChainIds = htmlspecialchars((string) $f['removeVenueChainIds'], ENT_QUOTES, 'UTF-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="removeVenueChainIds" maxlength="75" value="', $removeVenueChainIds, '" placeHolder="Remover Rede(s)" style="width: 14em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}
	if ($hasHours) {
		$hours = htmlspecialchars((string) ($f['hours'] ?? ''), ENT_QUOTES, 'UTF-8');
		echo '<input type="text" dojoType="dijit.form.TextBox" name="hours" value="', $hours, '" placeHolder="Horas" style="flex: 28 1 28em; min-width: 14em; max-width: 48em; margin-left: 5px;" onchange="verificarAlteracao(this, ', $i - 1, ')">', chr(10);
	}

	echo '<span id="result', $i - 1, '"></span>', chr(10), '</form>', chr(10), '</section>', chr(10);
}
?>
</div>
<div id="fixedtray-slot">
	<div id="fixedtray">
		<button id="saveButton" dojoType="dijit.form.Button" type="submit" name="saveButton" onclick="salvarVenues()" style="float: left; padding-right: 3px;">Salvar</button>
		<button id="backButton" dojoType="dijit.form.Button" type="button" onclick="history.go(-1)" name="backButton" style="float: left">Voltar</button>
		<div id="dropdownButtonContainer2" style="float: left"></div>
	</div>
</div>
</article>
<script>
if (typeof dojo !== 'undefined' && dojo.ready) {
	dojo.ready(function() {
		const fixedTray = document.getElementById('fixedtray');
		const fixedTraySlot = document.getElementById('fixedtray-slot');
		const listContainer = document.getElementById('listContainer');

		if (fixedTray && fixedTraySlot && listContainer) {
			let trayUpdateScheduled = false;
			listContainer.classList.add('csv-tray-managed');

			function setFixedTrayAnchored(anchored, trayHeight) {
				listContainer.classList.toggle('csv-tray-anchored', anchored);
				fixedTraySlot.style.height = anchored ? trayHeight + 'px' : '0px';
				if (fixedTray.classList.contains('is-in-flow') === anchored) {
					return;
				}

				const previousTop = fixedTray.getBoundingClientRect().top;
				fixedTray.classList.toggle('is-in-flow', anchored);
				fixedTray.style.transition = 'none';
				fixedTray.style.transform = 'none';

				const nextTop = fixedTray.getBoundingClientRect().top;
				const offset = previousTop - nextTop;
				fixedTray.style.transform = 'translateY(' + offset + 'px)';
				fixedTray.getBoundingClientRect();

				window.requestAnimationFrame(function() {
					fixedTray.style.transition = '';
					fixedTray.style.transform = '';
				});
			}

			function updateFixedTrayPosition() {
				const trayHeight = Math.ceil(fixedTray.getBoundingClientRect().height);
				listContainer.style.setProperty('--fixedtray-height', trayHeight + 'px');

				const initialListBounds = listContainer.getBoundingClientRect();
				const listStyles = window.getComputedStyle(listContainer);
				const verticalExtras = listStyles.boxSizing === 'border-box'
					? 0
					: parseFloat(listStyles.paddingTop) + parseFloat(listStyles.paddingBottom)
						+ parseFloat(listStyles.borderTopWidth) + parseFloat(listStyles.borderBottomWidth);
				const pageBottomMargin = parseFloat(window.getComputedStyle(document.body).marginBottom);
				const availableListHeight = window.innerHeight - initialListBounds.top - trayHeight - 8
					- verticalExtras - pageBottomMargin;
				listContainer.style.setProperty('--csv-tray-fit-height', Math.max(0, availableListHeight) + 'px');

				const listBounds = listContainer.getBoundingClientRect();
				const availableBottom = window.innerHeight - pageBottomMargin;
				const listAndTrayFitViewport = listBounds.top >= 0
					&& listBounds.bottom + trayHeight + 8 <= availableBottom;

				setFixedTrayAnchored(listAndTrayFitViewport, trayHeight);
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
			if (typeof ResizeObserver !== 'undefined') {
				const trayResizeObserver = new ResizeObserver(scheduleFixedTrayUpdate);
				trayResizeObserver.observe(fixedTray);
				trayResizeObserver.observe(listContainer);
			}
			if (document.fonts && document.fonts.ready) {
				document.fonts.ready.then(scheduleFixedTrayUpdate);
			}
			scheduleFixedTrayUpdate();
		}
	});
}
</script>
</body>
</html>

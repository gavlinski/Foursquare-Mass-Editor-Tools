dojo.require("dijit.ProgressBar");
dojo.require("dijit.Dialog");
dojo.require("dijit.form.Button");
dojo.require("dijit.form.ComboButton");
dojo.require("dijit.form.CheckBox");
dojo.require("dijit.form.TextBox");
dojo.require("dijit.form.SimpleTextarea");
dojo.require("dijit.form.ToggleButton");
dojo.require("dijit.form.NumberSpinner");
dojo.require("dijit.Tooltip");
dojo.require("dijit.form.FilteringSelect");
dojo.require("dojo.data.ItemFileReadStore");
dojo.require("dijit.Tree");
dojo.require("dijit.Menu");
dojo.require("dijit.MenuSeparator");
dojo.require("dojo.cookie");
dojo.require("dijit.form.Select");

var DATA_VERSIONAMENTO = "20250401";
var CHAIN_AUTOCOMPLETE_VERSION = "20261006";
var MESES = new Array("01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12");

// Utilitários de logging (isLocalhost, debugLog, debugInfo) são providos por session-manager.js

var modo;
var DADOS_COMPLETOS = 0;
var DADOS_PARCIAIS = 1;

var CATEGORIA_HOME = "4bf58dd8d48988d103941735";
/*** States & Municipalities: City, County, Country, Neighborhood, State, Town, Village ***/
var CATEGORIAS_STATES_MUNICIPALITIES = [
	"530e33ccbcbc57f1066bbfe4", "50aa9e094b90af0d42d5de0d", "5345731ebcbc57f1066c39b2",
	"530e33ccbcbc57f1066bbff7", "4f2a25ac4b909258e854f55f", "530e33ccbcbc57f1066bbff8",
	"530e33ccbcbc57f1066bbff3", "530e33ccbcbc57f1066bbff9"
];
var CATEGORIA_CITY = "50aa9e094b90af0d42d5de0d";

var oauth_token; // Inicializado via dojo.ready() após módulos carregarem
var txt = "";
var json = "";

var csv = [];
var relatorio = [];

// Inicializa variáveis que dependem de módulos Dojo
dojo.ready(function() {
	oauth_token = getOauthToken();
});

function getOauthToken() {
	if (oauth_token && oauth_token !== "undefined" && oauth_token !== "null")
		return oauth_token;

	if (window.appBootstrap && window.appBootstrap.oauthToken) {
		oauth_token = window.appBootstrap.oauthToken;
		return oauth_token;
	}

	var cookieToken = dojo.cookie("oauth_token");
	if (cookieToken && cookieToken !== "undefined" && cookieToken !== "null") {
		oauth_token = cookieToken;
		return oauth_token;
	}

	return "";
}

function handleMissingOauthToken(contexto) {
	var mensagem = "Sessão indisponível para " + contexto + ". Faça login novamente.";
	debugLog("⚠️ " + mensagem);

	if (window.sessionStatusBarAPI)
		window.sessionStatusBarAPI.updateStatus(mensagem, "error", false);

	if (window.sessionManager && typeof window.sessionManager.handleCriticalSessionFailure === "function") {
		window.sessionManager.handleCriticalSessionFailure(mensagem, {
			title: "Sessão indisponível",
			redirectUrl: "index.php"
		});
	} else {
		setTimeout(function() {
			window.location.href = "index.php";
		}, 800);
	}

	return false;
}

function notificarEdicao(mensagem, tipo) {
	if (window.sessionManager && typeof window.sessionManager.showApplicationAlert === "function") {
		window.sessionManager.showApplicationAlert(mensagem, tipo).catch(function(error) {
			console.error("❌ Não foi possível exibir o alerta da edição:", error);
		});
		return;
	}
	console.error("❌ O diálogo da edição não está disponível:", mensagem);
}

var categorias = [];
var redes = [];
var horarios = [];
var requisicoesHorarios = [];
var horasDialogo = { dias: {}, alvos: [], geracao: 0 };
var store = {};
var categorySearchWidget = null;
var categorySearchItems = [];
var categoryPaths = {};

var timer;
var timerRede;
var timerBuscaRede;
var xhrBuscaRede;
var sequenciaBuscaRede = 0;

var redesInfoCache = {};
var wsidBuscaRede = "";
try {
	var savedRedesCache = localStorage.getItem('redes_cache');
	if (savedRedesCache) redesInfoCache = JSON.parse(savedRedesCache);
} catch(e) {}

var pendingChainRequests = {};

function obterWsidBuscaRede() {
	if (wsidBuscaRede) return wsidBuscaRede;
	var caracteres = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
	var bytes = new Uint8Array(30);
	if (window.crypto && window.crypto.getRandomValues) {
		window.crypto.getRandomValues(bytes);
	} else {
		for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
	}
	for (var j = 0; j < bytes.length; j++) wsidBuscaRede += caracteres.charAt(bytes[j] % caracteres.length);
	return wsidBuscaRede;
}

function obterNivelPlacemaker() {
	var nivel = window.appBootstrap && window.appBootstrap.superuserLevel;
	if ((nivel === undefined || nivel === null) && window.sessionManager && window.sessionManager.userInfo) {
		nivel = window.sessionManager.userInfo.superuser_level;
	}
	var nivelNumerico = parseInt(nivel, 10);
	return isNaN(nivelNumerico) ? 0 : nivelNumerico;
}

function formatarLogoRede(logoObj) {
	var defaultLogo = "https://app.foursquare.com/img/categories_v2/none_bg_32.png";
	if (!logoObj || typeof logoObj !== "object") return defaultLogo;
	var prefix = logoObj.prefix || "";
	var suffix = logoObj.suffix || "";
	if (!prefix || !suffix) return defaultLogo;
	if (prefix.indexOf("img/general") > -1) {
		var cleanPrefix = prefix.replace(/\/+$/, "");
		var cleanSuffix = suffix.replace(/^\/+/, "");
		return cleanPrefix + "/32x32/" + cleanSuffix;
	}
	return prefix + "32" + suffix;
}

function formatarLogoRedeUrl(url) {
	var defaultLogo = "https://app.foursquare.com/img/categories_v2/none_bg_32.png";
	if (!url || typeof url !== "string") return defaultLogo;
	if (url.indexOf("32x32") > -1 || url.indexOf("none_bg_32.png") > -1) return url;
	if (url.indexOf("img/general") > -1) {
		return url.replace(/\/img\/general\/+/, "/img/general/32x32/");
	}
	return url;
}

function validarIdRede(cId) {
	return /^[a-f\d]{24}$/i.test(cId || "");
}

function obterItensRede(rede) {
	if (!rede) return [];
	if (Array.isArray(rede.items)) {
		return rede.items.map(function(item) {
			return { id: String(item.id || ""), name: String(item.name || ""), logo: String(item.logo || "") };
		});
	}
	function lerLista(valor) {
		if (Array.isArray(valor)) return valor;
		if (typeof valor !== "string" || valor === "") return [];
		try {
			var parsed = JSON.parse(valor);
			if (Array.isArray(parsed)) return parsed;
		} catch(e) {}
		return valor.split(",");
	}
	var ids = lerLista(rede.ids);
	var nomes = lerLista(rede.nomes);
	var logos = lerLista(rede.logos);
	return ids.filter(Boolean).map(function(id, index) {
		return { id: String(id), name: String(nomes[index] || ""), logo: String(logos[index] || "") };
	});
}

function atualizarCamposRedes(i) {
	redes[i] = new Rede(obterItensRede(redes[i]));
	var items = redes[i].items;
	if (dojo.byId("chid" + i)) dojo.byId("chid" + i).value = items.map(function(item) { return item.id; }).join(",");
	if (dojo.byId("chna" + i)) dojo.byId("chna" + i).value = JSON.stringify(items.map(function(item) { return item.name; }));
	if (dojo.byId("chic" + i)) dojo.byId("chic" + i).value = JSON.stringify(items.map(function(item) { return item.logo; }));
}

function urlLogoRedeSegura(url) {
	var defaultLogo = "https://app.foursquare.com/img/categories_v2/none_bg_32.png";
	if (typeof url !== "string" || url === "") return defaultLogo;
	var link = document.createElement("a");
	link.href = url;
	return link.protocol === "https:" ? link.href : defaultLogo;
}

function nomeRedeTooltip(item) {
	var nome = item && typeof item.name === "string" ? item.name.trim() : "";
	return nome || "Nome da rede indisponível";
}

function renderizarIconeRede(elemento, i, item, permitirEdicao, opacity) {
	while (elemento.firstChild) elemento.removeChild(elemento.firstChild);
	var target = elemento;
	var targetId = "chainImg" + i;
	if (permitirEdicao) {
		target = document.createElement("a");
		target.id = "chainLnk" + i;
		target.href = "#";
		target.addEventListener("click", function(event) {
			event.preventDefault();
			editarRedes(i);
		});
		elemento.appendChild(target);
		targetId = target.id;
	}
	var image = document.createElement("img");
	image.id = "chainImg" + i;
	image.alt = "Rede";
	image.style.height = "22px";
	image.style.width = "22px";
	image.style.marginLeft = "0px";
	image.style.opacity = String(opacity);
	image.onerror = function() {
		this.onerror = null;
		this.src = "https://app.foursquare.com/img/categories_v2/none_bg_32.png";
	};
	image.src = urlLogoRedeSegura(item && item.logo ? formatarLogoRedeUrl(item.logo) : "");
	target.appendChild(image);
	var tooltip = item ? nomeRedeTooltip(item) : (permitirEdicao ? "Sem rede definida (clique para adicionar)" : "Sem rede definida");
	createTooltip(targetId, "<span style=\"font-size: 12px\">" + escapeTooltipHtml(tooltip || "Sem rede definida") + "</span>");
}

function isRedesSelecionada() {
	if (window.appBootstrap && typeof window.appBootstrap.editChains === "boolean") {
		return window.appBootstrap.editChains;
	}
	var span = dojo.byId("chainIcone0");
	return span && span.style.display !== "none";
}

function buscarInfoRede(cId, i) {
	if (!validarIdRede(cId)) return;
	if (redesInfoCache[cId]) {
		aplicarInfoRedeNaLinha(cId, redesInfoCache[cId].nome, redesInfoCache[cId].logo, i);
		return;
	}
	if (pendingChainRequests[cId]) {
		pendingChainRequests[cId].push(i);
		return;
	}
	pendingChainRequests[cId] = [i];
	var token = getOauthToken();
	if (!token) {
		delete pendingChainRequests[cId];
		return;
	}

	var xhr = new XMLHttpRequest();
	var requestFinished = false;
	function liberarSolicitacaoPendente() {
		if (requestFinished) return;
		requestFinished = true;
		delete pendingChainRequests[cId];
	}
	xhr.open("GET", "https://api.foursquare.com/v2/chains/" + cId + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO, true);
	xhr.onreadystatechange = function() {
		if (xhr.readyState === 4 && !requestFinished) {
			var venueChain = null;
			if (xhr.status === 200) {
				try {
					var resp = JSON.parse(xhr.responseText);
					venueChain = resp && resp.response && resp.response.venueChain;
				} catch(e) {}
			}
			var nome = venueChain && venueChain.bestName && venueChain.bestName.name;
			if (typeof nome !== "string" || !nome.trim()) {
				liberarSolicitacaoPendente();
				return;
			}
			var logo = formatarLogoRede(venueChain.logo);
			var linhas = pendingChainRequests[cId] || [];
			liberarSolicitacaoPendente();
			redesInfoCache[cId] = { nome: nome, logo: logo };
			try {
				localStorage.setItem('redes_cache', JSON.stringify(redesInfoCache));
			} catch(e) {}
			for (var idx = 0; idx < linhas.length; idx++) {
				aplicarInfoRedeNaLinha(cId, nome, logo, linhas[idx]);
			}
		}
	};
	xhr.onerror = liberarSolicitacaoPendente;
	xhr.ontimeout = liberarSolicitacaoPendente;
	xhr.onabort = liberarSolicitacaoPendente;
	xhr.send();
}

function atualizarTooltipRedes(i, targetId) {
	var nomes = obterItensRede(redes[i]).map(nomeRedeTooltip).join(", ");
	createTooltip(targetId || "chainLnk" + i, "<span style=\"font-size: 12px\">" + escapeTooltipHtml(nomes || "Sem rede definida") + "</span>");
}

function processarRedesVenue(venue, i) {
	redes[i] = new Rede([]);
	if (!isRedesSelecionada()) {
		if (dojo.byId("chid" + i)) dojo.byId("chid" + i).value = "";
		if (dojo.byId("chna" + i)) dojo.byId("chna" + i).value = "";
		if (dojo.byId("chic" + i)) dojo.byId("chic" + i).value = "";
		return;
	}

	if (venue.venueChains && venue.venueChains.length > 0) {
		for (var c = 0; c < venue.venueChains.length; c++) {
			var vChain = venue.venueChains[c];
			var cId = vChain.id || "";
			var cNome = "";
			var cLogo = "";

			if (vChain.bestName && vChain.bestName.name) cNome = vChain.bestName.name;
			if (vChain.logo) cLogo = formatarLogoRede(vChain.logo);

			if (cId && (!cNome || !cLogo || cLogo.indexOf("none_bg_32.png") > -1)) {
				if (redesInfoCache[cId]) {
					cNome = redesInfoCache[cId].nome;
					cLogo = redesInfoCache[cId].logo;
				} else {
					cLogo = cLogo || "https://app.foursquare.com/img/categories_v2/none_bg_32.png";
					buscarInfoRede(cId, i);
				}
			} else if (cId && cNome && cLogo) {
				redesInfoCache[cId] = { nome: cNome, logo: cLogo };
				try { localStorage.setItem('redes_cache', JSON.stringify(redesInfoCache)); } catch(e) {}
			}

			redes[i].items.push({ id: cId, name: cNome, logo: cLogo });
		}
	}
	atualizarCamposRedes(i);
}

function atualizarIconeRede(i, permitirEdicao) {
	var chainIconeElem = dojo.byId("chainIcone" + i);
	if (!chainIconeElem) return;
	if (!isRedesSelecionada()) {
		chainIconeElem.style.display = "none";
		chainIconeElem.innerHTML = "";
		return;
	}

	chainIconeElem.style.display = "inline";
	var items = obterItensRede(redes[i]);
	renderizarIconeRede(chainIconeElem, i, items[0] || null, permitirEdicao, items.length ? 1 : (permitirEdicao ? 0.4 : 0.2));
}

function aplicarInfoRedeNaLinha(cId, nome, logo, i) {
	if (!document.forms[i]) return;
	var chainImg = dojo.byId("chainImg" + i);
	if (!chainImg) {
		chainImg = dojo.byId("chainLnk" + i);
	}
	var items = obterItensRede(redes[i]);
	var chainIndex = items.findIndex(function(item) { return item.id === cId; });
	if (chainIndex !== -1) {
		items[chainIndex].name = nome;
		items[chainIndex].logo = logo;
		redes[i] = new Rede(items);
		atualizarCamposRedes(i);
	}
	if (items.length && items[0].id === cId && chainImg && logo && logo.indexOf("none_bg_32.png") === -1) {
		chainImg.src = urlLogoRedeSegura(logo);
		chainImg.style.opacity = "1";
	}
	atualizarTooltipRedes(i);
}

var totalCarregadas = 0;
var totalNaoCarregadas = 0;

var linhasEditadas = [];
var totalParaSalvar = 0;
var totalEditadas = 0;

var linhasSelecionadas = [];
var totalSelecionadas = 0;

var failedRequests = {};
var totalParaSinalizar = 0;
var totalSinalizadas = 0;
var linhaVenueComMaisCheckins = -1;

var totalProgresso = 0;
var totalTimeout = 0;

var actionButton = "";

// Array para rastrear quais venues têm dados completos (modo DADOS_COMPLETOS ou recarregadas)
var venuesComDadosCompletos = [];

// Torna locais global para integração com Google Maps
window.locais = [];
// Variáveis legacas removidas - usando apenas window.googleMaps

var columnsStartIndex = 2;
//var totalInputsHidden = 14;
/*** Visible/editable input fields ***/
//var colunas = 0;

var venuellOriginais = [];

function addZero(i) {
	if (i < 10)
		i = "0" + i;
	return i;
}

function getDataHora() {
	var d = new Date();
	var dia = addZero(d.getDate());
	var horas = addZero(d.getHours());
	var minutos = addZero(d.getMinutes());
	var segundos = addZero(d.getSeconds());
	return dia + "/" + MESES[d.getMonth()] + "/" + d.getFullYear() + " " + horas + ":" + minutos + ":" + segundos;
}

function atualizarDicaResultado(item, imagem, dica) {
	try {
		dojo.byId(item).innerHTML = imagem;
		createTooltip(item, dica);
	} catch(e) {
		//console.log(e);
	}
}

function atualizarEditadas(i, timeout) {
	if (timeout == false) {
		linhasEditadas.splice(linhasEditadas.indexOf(i), 1);

		// Remove indicador visual de edição e erro após salvar com sucesso
		var linhaElement = dojo.byId("linha" + i);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited");
			dojo.removeClass(linhaElement, "error"); // Remove erro se existir
		}
	}
	totalEditadas++;
	var editadas = linhasEditadas.length - totalTimeout;
	dijit.byId("saveProgress").update({maximum: totalParaSalvar, progress: totalEditadas});
	if (editadas > 1)
		dijit.byId("dlg_save").set("title", "Salvando " + editadas + " locais...");
	else if (editadas == 1)
		dijit.byId("dlg_save").set("title", "Salvando 1 local...");
	else if (editadas == 0) {
		dijit.byId("saveButton").setAttribute('disabled', false);
		dijit.byId("reloadButton").setAttribute('disabled', false);
		var title = totalProgresso + " de " + totalEditadas + " loca";
		if (totalEditadas > 1)
			title += "is";
		else
			title += "l";
		if (totalProgresso == 0)
			title += " editados";
		else if (totalProgresso == 1)
			title += " editado com sucesso";
		else
			title += " editados com sucesso";
		dijit.byId("dlg_save").set("title", title);
		timer = setTimeout(function fecharPbSalvar() {
			dijit.byId("dlg_save").hide();
		}, 3000);
	}
}

function atualizarSinalizadas(i, timeout) {
	if (timeout == false)
		linhasSelecionadas.splice(linhasSelecionadas.indexOf(parseInt(i)), 1);
	totalSinalizadas++;
	var selecionadas = linhasSelecionadas.length - totalTimeout;
	dijit.byId("saveProgress").update({maximum: totalParaSinalizar, progress: totalSinalizadas});
	if (selecionadas > 1)
		dijit.byId("dlg_save").set("title", "Sinalizando " + selecionadas + " locais...");
	else if (selecionadas == 1)
		dijit.byId("dlg_save").set("title", "Sinalizando 1 local...");
	else if (selecionadas == 0) {
		dijit.byId("menuSinalizar").setAttribute('disabled', false);
		var title = totalProgresso + " de " + totalSinalizadas + (totalSinalizadas > 1 ? " locais" : " local");
		if (totalProgresso == 0)
			title += " sinalizados";
		else if (totalProgresso == 1)
			title += " sinalizado com sucesso";
		else
			title += " sinalizados com sucesso";
		dijit.byId("dlg_save").set("title", title);
		if (timeout == false && linhaVenueComMaisCheckins !== -1)
			dijit.byId(dojo.query("input[name=selecao]")[linhaVenueComMaisCheckins].id).setChecked(false);
		if (dojo.query("input[name=selecao]:enabled").length == 0)
			dijit.byId("menuSelecionar").setAttribute('disabled', true);
		timer = setTimeout(function fecharPbSalvar() {
			dijit.byId("dlg_save").hide();
		}, 3000);
	}
}

function atualizarFalhas(metodo, i, acao, timeout) {
	if (metodo == "GET") {
		desabilitarLinha(i);
		totalNaoCarregadas++;

		// Adiciona indicador visual de erro
		var linhaElement = dojo.byId("linha" + i);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited"); // Remove estado editado se existir
			dojo.addClass(linhaElement, "error");
		}

		/*** Se tiver sido a última venue a ser carregada ***/
		if (totalCarregadas == (document.forms.length - totalNaoCarregadas)) {
			limparLinhasEditadas();
			// Atualiza marcadores se o mapa estiver carregado
			if (window.googleMaps && window.googleMaps.map && window.locais.length > 0) {
				window.googleMaps.updateMarkers(window.locais);
			}
			/*** Se nenhuma venue tiver sido carregada ***/
			if (totalNaoCarregadas == document.forms.length) {
				dijit.byId("menuSelecionar").setAttribute('disabled', true);
				dijit.byId("menuEditar").setAttribute('disabled', true);
				dijit.byId("menuExportar").setAttribute('disabled', true);
			}
		}
	} else if (metodo == "POST") {
		if (acao == "edit")
			atualizarEditadas(i, timeout);
		else if (acao == "flag")
			atualizarSinalizadas(i, timeout);
	}

	// Adiciona indicador visual de erro para POST (save/flag)
	if (metodo == "POST") {
		var linhaElement = dojo.byId("linha" + i);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited"); // Remove estado editado
			dojo.addClass(linhaElement, "error");
		}
	}
}

/**
 * Limpa o array de linhas editadas e remove indicadores visuais
 * Chamada após salvar com sucesso ou ao recarregar dados
 */
function limparLinhasEditadas() {
	// Remove classe visual de todas as linhas editadas
	for (var i = 0; i < linhasEditadas.length; i++) {
		var linhaElement = dojo.byId("linha" + linhasEditadas[i]);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited");
			dojo.removeClass(linhaElement, "error"); // Remove erro também
		}
	}
	linhasEditadas = [];
	dijit.byId("saveButton").setAttribute('disabled', false);
	dijit.byId("reloadButton").setAttribute('disabled', false);
}

function marcarLinhaEditada(i) {
	var indice = parseInt(i);
	if (linhasEditadas.indexOf(indice) === -1) {
		linhasEditadas.push(indice);
	}
	var linhaElement = dojo.byId("linha" + indice);
	if (linhaElement && !dojo.hasClass(linhaElement, "edited")) {
		dojo.addClass(linhaElement, "edited");
	}
	var saveButton = dijit.byId("saveButton");
	if (saveButton) saveButton.set("disabled", false);
}

function desabilitarLinha(i) {
	dojo.query('#linha' + i + ' input').forEach(
		function(inputElem) {
			//console.log(inputElem);
			if ((inputElem.type == 'checkbox') && (dijit.byId(inputElem.id).get("checked") == true))
				dijit.byId(inputElem.id).setChecked(false);
			if (inputElem.type == 'text') //|| (inputElem.type == 'checkbox')) //&& ((inputElem.value == ' ') || (inputElem.value == '')))
				dijit.byId(inputElem.id).setDisabled(true);
			if (dojo.byId("cid" + i).value == "")
				dojo.byId("icone" + i).innerHTML = "<img id=catImg" + i + " src='https://foursquare.com/img/categories_v2/none_bg_32.png' style='height: 22px; width: 22px; margin-left: 0px'>";
			else {
				dojo.byId("icone" + i).innerHTML = "<img id=catImg" + i + " src='" + dojo.byId("cic" + i).value.split(",", 1)[0] + "' style='height: 22px; width: 22px; margin-left: 0px'>";
				createTooltip("catImg" + i, "<span style=\"font-size: 12px\">" + dojo.byId("cna" + i).value.replace(/,/gi, ", ") + "</span>");
			}
			if (dojo.byId("chainIcone" + i)) {
				var chainItems = obterItensRede(redes[i]);
				renderizarIconeRede(dojo.byId("chainIcone" + i), i, chainItems[0] || null, false, chainItems.length ? 1 : 0.2);
			}
		}
	);
	var linhaEditada = linhasEditadas.indexOf(parseInt(i));
	if (linhaEditada != -1) {
		linhasEditadas.splice(linhaEditada, 1);
		// Remove classe visual
		var linhaElement = dojo.byId("linha" + i);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited");
			dojo.removeClass(linhaElement, "error"); // Remove erro também
		}
	}
}

/**
 * Habilita todos os campos de texto de uma linha
 * Chamada antes de verificar se deve desabilitar baseado em categorias
 */
function habilitarCamposLinha(i) {
	dojo.query('#linha' + i + ' input').forEach(
		function(inputElem) {
			if (inputElem.type == 'text') {
				var widget = dijit.byId(inputElem.id);
				if (widget) {
					widget.setDisabled(false);
					// Remove readOnly também (usado em phone para categorias de estado/município)
					widget.attr("readOnly", false);
				}
			}
		}
	);
}

function compare(el1, el2, index) {
  return el1[index] == el2[index] ? 0 : (el1[index] < el2[index] ? -1 : 1);
}

function retryRequest(i) {
	if (failedRequests[i]) {
		if (failedRequests[i].acao === "edit" && horarios[i] && horarios[i].pendente) {
			if (totalEditadas < totalParaSalvar) {
				notificarEdicao("Aguarde a conclusão dos demais salvamentos antes de tentar novamente.", "warning");
				return;
			}
			clearTimeout(timer);
			salvarVenues();
			return;
		}
		var req = failedRequests[i];
		dojo.byId("result" + i).innerHTML = "<img src='img/loading.gif' alt='Retrying...'>";
		xmlhttpRequest(req.metodo, req.endpoint, req.acao, req.dados, i);
	}
}

var DIAS_HORAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function formatarNomeDiasHoras(dias, capitalizar) {
	var numericos = dias.filter(function(dia, indice) {
		return dias.indexOf(dia) === indice;
	}).sort(function(a, b) { return a - b; });
	var partes = [];
	for (var inicio = 0; inicio < numericos.length;) {
		var fim = inicio;
		while (fim + 1 < numericos.length && numericos[fim + 1] === numericos[fim] + 1) fim++;
		var primeiro = DIAS_HORAS[numericos[inicio] - 1];
		var ultimo = DIAS_HORAS[numericos[fim] - 1];
		if (capitalizar) {
			primeiro = primeiro.charAt(0).toUpperCase() + primeiro.slice(1);
			ultimo = ultimo.charAt(0).toUpperCase() + ultimo.slice(1);
		}
		partes.push(primeiro === ultimo ? primeiro : primeiro + "–" + ultimo);
		inicio = fim + 1;
	}
	return partes.join(", ");
}

function minutosHoras(valor, fim) {
	var match = /^(\+)?(\d{2})(\d{2})$/.exec(valor);
	if (!match) throw new Error("Horário inválido: " + valor);
	var hora = Number(match[2]), minuto = Number(match[3]);
	if (minuto > 59 || hora > 24 || (hora === 24 && minuto !== 0) ||
		(!fim && (match[1] || hora === 24)) || (match[1] && hora === 24))
		throw new Error("Horário inválido: " + valor);
	return hora * 60 + minuto + (match[1] ? 1440 : 0);
}

function formatarTooltipIntervaloHoras(segmento) {
	minutosHoras(segmento.inicio, false);
	minutosHoras(segmento.fim, true);
	return formatarIntervaloHoras(segmento);
}

function compararIntervalosHorasExibicao(a, b) {
	return Number(Boolean(a.label)) - Number(Boolean(b.label)) ||
		String(a.inicio || "").localeCompare(String(b.inicio || "")) ||
		String(a.fim || "").localeCompare(String(b.fim || "")) ||
		String(a.label || "").localeCompare(String(b.label || ""));
}

function consolidarIntervalosHoras(segmentos) {
	var intervalos = segmentos.map(function(segmento) {
		var inicio = minutosHoras(segmento.inicio, false);
		var fim = segmento.inicio === "0000" && segmento.fim === "2359"
			? 1440 : minutosHoras(segmento.fim, true);
		return { inicio: segmento.inicio, fim: segmento.fim, inicioMin: inicio, fimMin: fim };
	}).sort(function(a, b) { return a.inicioMin - b.inicioMin || a.fimMin - b.fimMin; });
	return intervalos.reduce(function(resultado, intervalo) {
		var ultimo = resultado[resultado.length - 1];
		if (!ultimo || intervalo.inicioMin > ultimo.fimMin) {
			resultado.push(intervalo);
		} else if (intervalo.fimMin > ultimo.fimMin) {
			ultimo.fim = intervalo.fim;
			ultimo.fimMin = intervalo.fimMin;
		}
		return resultado;
	}, []);
}

function formatarTooltipHorarioRenderizado(texto) {
	var match = /^(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$/.exec(texto.trim());
	if (match && Number(match[1]) === 0 && match[2] === "00" &&
		((Number(match[3]) === 0 && match[4] === "00") ||
		(match[3] === "23" && match[4] === "59") || (match[3] === "24" && match[4] === "00")))
		return "24 horas";
	return texto;
}

function formatarIntervaloApiSeguro(inicio, fim) {
	try {
		return formatarTooltipIntervaloHoras({ inicio: inicio, fim: fim });
	} catch (error) {
		debugLog("⚠️ Intervalo de horário não interpretável:", error.message);
		return inicio + "–" + fim;
	}
}

function validarSegmentosHoras(segmentos) {
	var intervalos = segmentos.map(function(segmento) {
		if (!Number.isInteger(segmento.dia) || segmento.dia < 1 || segmento.dia > 7)
			throw new Error("Dia inválido.");
		if (segmento.label !== undefined && (typeof segmento.label !== "string" || !segmento.label.trim()))
			throw new Error("O rótulo do horário não pode ficar vazio.");
		var inicio = minutosHoras(segmento.inicio, false);
		var fim = minutosHoras(segmento.fim, true);
		if (fim <= inicio || fim - inicio > 1440)
			throw new Error("O fim deve ser posterior ao início, com duração de até 24 horas.");
		return {
			inicio: (segmento.dia - 1) * 1440 + inicio,
			fim: (segmento.dia - 1) * 1440 + fim,
			label: segmento.label || ""
		};
	});
	for (var i = 0; i < intervalos.length; i++) {
		for (var j = i + 1; j < intervalos.length; j++) {
			if (intervalos[i].label !== intervalos[j].label) continue;
			for (var deslocamento = -10080; deslocamento <= 10080; deslocamento += 10080) {
				if (intervalos[i].inicio < intervalos[j].fim + deslocamento &&
					intervalos[j].inicio + deslocamento < intervalos[i].fim)
					throw new Error("Há intervalos duplicados ou sobrepostos, inclusive entre dias.");
			}
		}
	}
	return segmentos;
}

function serializarHoras(segmentos) {
	return validarSegmentosHoras(segmentos.slice()).sort(function(a, b) {
		return a.dia - b.dia || minutosHoras(a.inicio, false) - minutosHoras(b.inicio, false) ||
			String(a.label || "").localeCompare(String(b.label || ""));
	}).map(function(s) {
		return s.dia + "," + s.inicio + "," + s.fim + (s.label ? "," + s.label : "");
	}).join(";");
}

function diasHorasApi(dias) {
	if (Array.isArray(dias)) {
		if (!dias.length || dias.some(function(dia) { return !Number.isInteger(dia) || dia < 1 || dia > 7; }))
			throw new Error("Dias dos horários não estão estruturados.");
		return dias;
	}
	if (typeof dias !== "string" || !dias.trim())
		throw new Error("Dias dos horários não estão estruturados.");
	var nomes = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
	var resultado = [];
	dias.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s*,\s*/).forEach(function(grupo) {
		var match = /^(seg|ter|qua|qui|sex|sab|dom)\.?(?:\s*[-–—]\s*(seg|ter|qua|qui|sex|sab|dom)\.?)?$/.exec(grupo.trim());
		if (!match) throw new Error("Dias dos horários não estão estruturados.");
		var primeiro = nomes.indexOf(match[1]), ultimo = match[2] ? nomes.indexOf(match[2]) : primeiro;
		if (ultimo < primeiro) throw new Error("Intervalo de dias não interpretável.");
		for (var dia = primeiro; dia <= ultimo; dia++) {
			if (resultado.indexOf(dia + 1) === -1) resultado.push(dia + 1);
		}
	});
	return resultado;
}

function lerHorasApi(response) {
	var hours = response && response.hours;
	if (!hours || !Array.isArray(hours.timeframes) || !hours.timeframes.length)
		throw new Error("Horários existentes indisponíveis.");
	var segmentos = [];
	hours.timeframes.forEach(function(frame) {
		var dias = diasHorasApi(frame.days);
		if (!Array.isArray(frame.open))
			throw new Error("Horários existentes não podem ser reconstruídos com segurança.");
		if (!Array.isArray(frame.segments))
			throw new Error("Horários existentes não podem ser reconstruídos com segurança.");
		function adicionarIntervalo(dia, intervalo, label) {
			var inicio = intervalo && intervalo.start, fim = intervalo && intervalo.end;
			if ((typeof inicio !== "string" || typeof fim !== "string") && intervalo && typeof intervalo.renderedTime === "string") {
				var rendered = /^(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$/.exec(intervalo.renderedTime.trim());
				if (rendered) {
					inicio = rendered[1].padStart(2, "0") + rendered[2];
					fim = rendered[3].padStart(2, "0") + rendered[4];
					if (fim === "0000" && inicio === "0000") fim = "2400";
					else if (minutosHoras(fim, true) < minutosHoras(inicio, false)) fim = "+" + fim;
				}
			}
			if (inicio === "0000" && fim === "0000") fim = "2400";
			if (typeof inicio !== "string" || typeof fim !== "string")
				throw new Error("Horários existentes não estão estruturados.");
			var segmento = { dia: dia, inicio: inicio, fim: fim };
			if (label !== undefined) segmento.label = label;
			segmentos.push(segmento);
		}
		dias.forEach(function(dia) {
			(frame.open || []).forEach(function(open) { adicionarIntervalo(dia, open); });
			(frame.segments || []).forEach(function(segmento) {
				if (!segmento || typeof segmento.label !== "string" || !segmento.label.trim())
					throw new Error("Segmento nomeado sem rótulo não pode ser preservado.");
				if (Array.isArray(segmento.open)) {
					segmento.open.forEach(function(open) { adicionarIntervalo(dia, open, segmento.label); });
				} else {
					adicionarIntervalo(dia, segmento, segmento.label);
				}
			});
		});
	});
	if (!segmentos.length) throw new Error("Horários existentes indisponíveis.");
	validarSegmentosHoras(segmentos);
	return segmentos;
}

function estadoHorasApi(hours, campoPresente) {
	if (!campoPresente || !hours || typeof hours !== "object" || Array.isArray(hours))
		return "desconhecido";
	if (Object.keys(hours).length === 0) return "sem-horarios";
	if (!Array.isArray(hours.timeframes)) return "nao-interpretavel";
	if (hours.timeframes.length === 0) return "sem-horarios";
	var temConteudo = false, formatoAmbiguo = false;
	hours.timeframes.forEach(function(frame) {
		if (!frame || typeof frame !== "object" || Array.isArray(frame)) {
			formatoAmbiguo = true;
			return;
		}
		var temOpen = Object.prototype.hasOwnProperty.call(frame, "open");
		var temSegments = Object.prototype.hasOwnProperty.call(frame, "segments");
		if (temOpen && !Array.isArray(frame.open) || temSegments && !Array.isArray(frame.segments)) {
			formatoAmbiguo = true;
			return;
		}
		if (!temOpen || !temSegments) formatoAmbiguo = true;
		if (temOpen && frame.open.length || temSegments && frame.segments.length) temConteudo = true;
	});
	if (temConteudo || formatoAmbiguo) return "nao-interpretavel";
	return "sem-horarios";
}

function lerHorasBaseApi(hours) {
	if (!hours || !Array.isArray(hours.timeframes) || !hours.timeframes.length)
		throw new Error("Horários indisponíveis.");
	return lerHorasApi({ hours: hours });
}

function lerHorasReconhecidasApi(hours) {
	if (!hours || !Array.isArray(hours.timeframes) || !hours.timeframes.length)
		throw new Error("Horários indisponíveis.");
	var timeframes = hours.timeframes.map(function(frame) {
		return Object.assign({}, frame, {
			open: Array.isArray(frame && frame.open) ? frame.open : [],
			segments: []
		});
	});
	return lerHorasBaseApi({ timeframes: timeframes });
}

function lerTextoHoras(texto) {
	texto = texto.trim();
	if (texto === ":") return [];
	if (!texto) throw new Error("Informe horários para importar.");
	var segmentos = [];
	if (/^[1-7],/.test(texto)) {
		texto.split(";").forEach(function(parte) {
			var match = /^([1-7]),(\d{4}),(\+?\d{4})(?:,(.+))?$/.exec(parte.trim());
			if (!match) throw new Error("Formato da API inválido.");
			var segmento = { dia: Number(match[1]), inicio: match[2], fim: match[3] };
			if (match[4] !== undefined) segmento.label = match[4];
			segmentos.push(segmento);
		});
	} else {
		var dias = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
		texto.split(/\r?\n/).forEach(function(linha) {
			var normal = linha.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
			var match = /^(seg|ter|qua|qui|sex|sab|dom)(?:\s*[-–—]\s*(seg|ter|qua|qui|sex|sab|dom))?\s+(.+)$/.exec(normal);
			if (!match) throw new Error("Linha inválida: " + linha);
			var primeiro = dias.indexOf(match[1]), ultimo = match[2] ? dias.indexOf(match[2]) : primeiro;
			if (ultimo < primeiro) throw new Error("Intervalo de dias inválido: " + linha);
			match[3].split(",").forEach(function(intervalo) {
				var horas = /^\s*(\d{2}):(\d{2})\s*[-–—]\s*(\d{2}):(\d{2})\s*$/.exec(intervalo);
				if (!horas) throw new Error("Intervalo inválido: " + intervalo);
				var inicio = horas[1] + horas[2], fim = horas[3] + horas[4];
				var inicioMin = minutosHoras(inicio, false), fimMin = minutosHoras(fim, true);
				if (fimMin < inicioMin) fim = "+" + fim;
				for (var dia = primeiro; dia <= ultimo; dia++)
					segmentos.push({ dia: dia + 1, inicio: inicio, fim: fim });
			});
		});
	}
	return validarSegmentosHoras(segmentos);
}

function lerTextoHorasColados(texto) {
	texto = texto.trim();
	if (!texto || texto === ":" || /^[1-7],/.test(texto)) return lerTextoHoras(texto);
	var normal = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
	var nomes = {
		seg: 1, segunda: 1, monday: 1, mon: 1, m: 1,
		ter: 2, terca: 2, tuesday: 2, tues: 2, tue: 2,
		qua: 3, quarta: 3, wednesday: 3, wed: 3, w: 3,
		qui: 4, quinta: 4, thursday: 4, thurs: 4, thur: 4, thu: 4,
		sex: 5, sexta: 5, friday: 5, fri: 5, f: 5,
		sab: 6, sabado: 6, saturday: 6, sat: 6,
		dom: 7, domingo: 7, sunday: 7, sun: 7
	};
	var diaPadrao = "(segunda|terca|quarta|quinta|sexta|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|thurs|tues|thur|seg|ter|qua|qui|sex|sab|dom|mon|tue|wed|thu|fri|sat|sun|m|w|f)(?:-feira)?(?![a-z])";
	var diaInicio = new RegExp("^" + diaPadrao);
	var proximoDia = new RegExp("^\\s*([-–—]|a|to|e|and|,)\\s*" + diaPadrao);
	var temDias = new RegExp("(^|[^a-z])" + diaPadrao).test(normal);
	var intervaloPadrao = /^(\d{1,2})(?::(\d{2})|h(\d{2})?)?[ \t]*(am|pm)?[ \t]*[-–—][ \t]*(\d{1,2})(?::(\d{2})|h(\d{2})?)?[ \t]*(am|pm)?/;
	var segmentos = [], diasAtuais = null, posicao = 0;
	function converter(hora, minuto, periodo, fim, trecho) {
		hora = Number(hora);
		minuto = Number(minuto || "0");
		if (periodo) {
			if (hora < 1 || hora > 12)
				throw new Error("Horário AM/PM inválido no intervalo \"" + trecho + "\": use horas de 1 a 12.");
			hora = hora % 12 + (periodo === "pm" ? 12 : 0);
		}
		if (minuto > 59 || hora > 24 || (hora === 24 && (!fim || minuto !== 0)))
			throw new Error("Horário de " + (fim ? "fechamento" : "abertura") + " inválido no intervalo \"" +
				trecho + "\". Use minutos de 00 a 59 e horas de 00 a " + (fim ? "24:00" : "23") + ".");
		return String(addZero(hora)) + String(addZero(minuto));
	}
	while (posicao < normal.length) {
		var resto = normal.slice(posicao);
		var espaco = /^\s*/.exec(resto)[0];
		posicao += espaco.length;
		resto = normal.slice(posicao);
		if (!resto) break;
		var primeiro = diaInicio.exec(resto);
		if (primeiro) {
			var dias = [nomes[primeiro[1]]], ultimo = dias[0];
			posicao += primeiro[0].length;
			var seguinte;
			while ((seguinte = proximoDia.exec(normal.slice(posicao)))) {
				var dia = nomes[seguinte[2]];
				if (seguinte[1] === "-" || seguinte[1] === "–" || seguinte[1] === "—" ||
					seguinte[1] === "a" || seguinte[1] === "to") {
					if (dia < ultimo) throw new Error("Intervalo de dias inválido.");
					for (var d = ultimo + 1; d <= dia; d++) if (dias.indexOf(d) < 0) dias.push(d);
				} else if (dias.indexOf(dia) < 0) dias.push(dia);
				ultimo = dia;
				posicao += seguinte[0].length;
			}
			diasAtuais = dias;
		} else if (!diasAtuais) {
			if (temDias) throw new Error("Informe os dias antes do intervalo: " + resto);
			diasAtuais = [1, 2, 3, 4, 5, 6, 7];
		}
		resto = normal.slice(posicao).replace(/^\s+/, "");
		posicao = normal.length - resto.length;
		var intervalo = intervaloPadrao.exec(resto);
		if (!intervalo) throw new Error("Intervalo inválido: " + resto + ". Exemplo: 10h30-14h30.");
		if (Boolean(intervalo[4]) !== Boolean(intervalo[8])) {
			var semPeriodo = Number(intervalo[4] ? intervalo[5] : intervalo[1]);
			if (semPeriodo >= 1 && semPeriodo <= 12)
				throw new Error("Informe AM ou PM nos dois horários: " + intervalo[0]);
		}
		var inicio = converter(intervalo[1], intervalo[2] || intervalo[3], intervalo[4], false, intervalo[0]);
		var fim = converter(intervalo[5], intervalo[6] || intervalo[7], intervalo[8], true, intervalo[0]);
		if (minutosHoras(fim, true) <= minutosHoras(inicio, false))
			fim = fim === "0000" ? "2400" : "+" + fim;
		diasAtuais.forEach(function(dia) { segmentos.push({ dia: dia, inicio: inicio, fim: fim }); });
		posicao += intervalo[0].length;
		resto = normal.slice(posicao);
		var separador = /^(?:[ \t]*[,;|][ \t]*|[ \t]*\r?\n[ \t]*)/.exec(resto);
		if (separador) {
			posicao += separador[0].length;
			if (!normal.slice(posicao).trim()) throw new Error("Intervalo incompleto no fim do texto.");
		} else if (resto.trim()) {
			throw new Error("Trecho não interpretável: " + resto.trim());
		}
	}
	return validarSegmentosHoras(segmentos);
}

function atualizarCsvHoras(i) {
	var coluna = csv[0] && csv[0].indexOf("hours");
	if (coluna >= 0 && csv[i + 1])
		csv[i + 1][coluna] = '"' + (horarios[i] && horarios[i].valor || "").replace(/"/g, '""') + '"';
}

function atualizarCampoHoras(i) {
	var campo = document.forms[i].elements.namedItem("hours");
	if (!campo) return;
	var horario = horarios[i], widget = campo.id && dijit.byId(campo.id);
	if (widget) widget.set("value", horario && horario.valor || "", false);
	else campo.value = horario && horario.valor || "";
	atualizarCsvHoras(i);
	atualizarTooltipHoras(i);
}

function atualizarTooltipHoras(i) {
	var campo = document.forms[i].elements.namedItem("hours");
	if (!campo || !campo.id) return;
	var horario = horarios[i], linhas = [];
	if (horario && horario.pendente && !horario.valor.trim()) {
		dijit.hideTooltip(campo);
		destroyTooltip(campo.id);
		return;
	}
	if (horario && horario.segmentos && horario.segmentos.length) {
		var dias = DIAS_HORAS.map(function(_, dia) {
			var intervalos = horario.segmentos.filter(function(s) { return s.dia === dia + 1; });
			var gerais = consolidarIntervalosHoras(intervalos).map(formatarTooltipIntervaloHoras).join(", ") || "Fechado";
			var rotulos = intervalos.filter(function(s) { return s.label; })
				.sort(compararIntervalosHorasExibicao).map(function(s) {
					return { nome: s.label, horario: formatarTooltipIntervaloHoras({ inicio: s.inicio, fim: s.fim }) };
				});
			return { gerais: gerais, rotulos: rotulos };
		});
		var grupos = [];
		dias.forEach(function(dia, indice) {
			var chave = JSON.stringify({ gerais: dia.gerais, rotulos: dia.rotulos });
			var grupo = grupos.find(function(item) { return item.chave === chave; });
			if (!grupo) {
				grupo = { chave: chave, dias: [], texto: dia.gerais, rotulos: dia.rotulos };
				grupos.push(grupo);
			}
			grupo.dias.push(indice + 1);
		});
		grupos.forEach(function(grupo) {
			linhas.push({
				dia: formatarNomeDiasHoras(grupo.dias, true),
				texto: grupo.texto,
				rotulos: grupo.rotulos
			});
		});
		(horario.detalhes || []).forEach(function(detalhe) { linhas.push(detalhe); });
	} else if (horario && horario.descricao) {
		linhas = horario.descricao;
	} else {
		var erro = horario && horario.erro || "Horários indisponíveis";
		linhas = horario && horario.estado === "sem-horarios"
			? ["Nenhum horário cadastrado"]
			: [/horários existentes indisponíveis/i.test(erro) ? "Horários indisponíveis" : erro];
	}
	createTooltip(campo.id, '<span style="font-size: 12px">' + linhas.map(function(linha) {
		if (typeof linha === "string") return escapeTooltipHtml(linha);
		return "<strong>" + escapeTooltipHtml(linha.dia) + ":</strong> " + escapeTooltipHtml(linha.texto) +
			linha.rotulos.map(function(rotulo) {
				return ", <strong>" + escapeTooltipHtml(rotulo.nome) + ":</strong> " + escapeTooltipHtml(rotulo.horario);
			}).join("");
	}).join("<br>") + "</span>");
}

function descricaoHorasApi(hours) {
	if (!hours || !Array.isArray(hours.timeframes)) return [];
	var linhas = hours.timeframes.reduce(function(resultado, frame) {
		if (!frame || !Array.isArray(frame.open)) return resultado;
		var dias = frame.days;
		if (Array.isArray(dias)) {
			dias = dias.map(function(dia) {
				return Number.isInteger(dia) && dia >= 1 && dia <= 7 ? DIAS_HORAS[dia - 1] : "";
			}).filter(Boolean).join(", ");
		}
		if (typeof dias !== "string" || !dias) return resultado;
		var intervalos = frame.open.map(function(open) {
			if (!open) return "";
			if (typeof open.renderedTime === "string") return formatarTooltipHorarioRenderizado(open.renderedTime);
			if (typeof open.start === "string" && /^\d{4}$/.test(open.start) &&
				typeof open.end === "string" && /^\+?\d{4}$/.test(open.end))
				return formatarIntervaloApiSeguro(open.start, open.end);
			return "";
		}).filter(Boolean);
		var descricao = intervalos.join(", ") || (!frame.open.length ? "Fechado" : "Horários não interpretáveis");
		resultado.push(dias + ": " + descricao);
		return resultado;
	}, []);
	return linhas.concat(detalhesHorasApi(hours));
}

function detalhesHorasApi(hours) {
	if (!hours || !Array.isArray(hours.timeframes)) return [];
	return hours.timeframes.reduce(function(linhas, frame) {
		(Array.isArray(frame && frame.segments) ? frame.segments : []).forEach(function(segmento) {
			if (!segmento || typeof segmento !== "object") return;
			var nome = typeof segmento.label === "string" && segmento.label.trim()
				? segmento.label.trim()
				: "Horário adicional";
			var tempos = [];
			function incluirIntervalo(intervalo) {
				if (!intervalo) return;
				if (typeof intervalo.renderedTime === "string") {
					tempos.push(formatarTooltipHorarioRenderizado(intervalo.renderedTime));
				} else if (typeof intervalo.start === "string" && /^\+?\d{4}$/.test(intervalo.start) &&
					typeof intervalo.end === "string" && /^\+?\d{4}$/.test(intervalo.end)) {
					tempos.push(formatarIntervaloApiSeguro(intervalo.start, intervalo.end));
				}
			}
			incluirIntervalo(segmento);
			(Array.isArray(segmento.open) ? segmento.open : []).forEach(incluirIntervalo);
			linhas.push(nome + (tempos.length ? ": " + tempos.join(", ") : ""));
		});
		return linhas;
	}, []);
}

function carregarHorasDisponiveis(venue, i) {
	var opcoes = [venue.hours, venue.defaultHours];
	var estadoVazio = false, horarioNaoInterpretavel = null;
	for (var descricaoIndex = 0; descricaoIndex < opcoes.length; descricaoIndex++) {
		if (opcoes[descricaoIndex] === undefined || opcoes[descricaoIndex] === null) continue;
		var estado = estadoHorasApi(opcoes[descricaoIndex], true);
		if (estado === "sem-horarios") {
			estadoVazio = true;
			continue;
		}
		var descricaoDisponivel = descricaoHorasApi(opcoes[descricaoIndex]);
		try {
			var segmentos = lerHorasBaseApi(opcoes[descricaoIndex]);
			horarios[i] = {
				estado: "conhecido",
				conhecido: true,
				segmentos: segmentos,
				valor: serializarHoras(segmentos),
				pendente: false
			};
			atualizarCampoHoras(i);
			return true;
		} catch (error) {
			if (estado !== "nao-interpretavel") {
				debugLog("⚠️ Horários da venue não reconstruíveis:", error.message);
				continue;
			}
			var segmentosReconhecidos = [];
			try {
				segmentosReconhecidos = lerHorasReconhecidasApi(opcoes[descricaoIndex]);
			} catch (error) {
				debugLog("⚠️ Horários parciais da venue não reconstruíveis:", error.message);
			}
			horarios[i] = {
				estado: "nao-interpretavel",
				conhecido: false,
				segmentos: segmentosReconhecidos,
				valor: serializarHoras(segmentosReconhecidos),
				pendente: false,
				detalhes: detalhesHorasApi(opcoes[descricaoIndex]),
				descricao: descricaoDisponivel
			};
			horarioNaoInterpretavel = horarios[i];
		}
	}
	if (horarioNaoInterpretavel) {
		horarios[i] = horarioNaoInterpretavel;
		return false;
	}
	if (estadoVazio) {
		horarios[i] = { estado: "sem-horarios", conhecido: false, segmentos: [], valor: "", pendente: false };
		atualizarCampoHoras(i);
		return true;
	}
	return false;
}

function carregarHorarioVenue(i, token) {
	if (requisicoesHorarios[i]) return requisicoesHorarios[i].promessa;
	if (horarios[i] && (horarios[i].conhecido || horarios[i].estado === "sem-horarios" ||
		horarios[i].pendente || horarios[i].consultado)) return Promise.resolve();
	var requisicao = {};
	requisicoesHorarios[i] = requisicao;
	requisicao.promessa = new Promise(function(resolve) {
		var url = "https://api.foursquare.com/v2/venues/" + encodeURIComponent(document.forms[i]["venue"].value) +
			"/hours?oauth_token=" + encodeURIComponent(token) + "&v=" + DATA_VERSIONAMENTO;
		xmlhttpRequest("GET", url, "hours", null, i, {
			success: function(response) {
				if (requisicoesHorarios[i] !== requisicao) { resolve(); return; }
				try {
					var hours = response && response.hours;
					var estado = estadoHorasApi(hours, Boolean(response && Object.prototype.hasOwnProperty.call(response, "hours")));
					if (estado === "sem-horarios") {
						horarios[i] = {
							estado: "sem-horarios", conhecido: false, segmentos: [], valor: "", pendente: false, consultado: true
						};
					} else if (estado === "desconhecido") {
						horarios[i] = {
							estado: "desconhecido", conhecido: false, segmentos: [], valor: "", pendente: false,
							consultado: true, erro: "Horários não retornados pela API"
						};
					} else {
						var segmentos = lerHorasBaseApi(hours);
						horarios[i] = {
							estado: "conhecido",
							conhecido: true,
							segmentos: segmentos,
							valor: serializarHoras(segmentos),
							pendente: false,
							consultado: true
						};
					}
					atualizarCampoHoras(i);
				} catch (error) {
					var horasResposta = response && response.hours;
					var descricao = descricaoHorasApi(horasResposta);
					var estadoResposta = estadoHorasApi(horasResposta,
						Boolean(response && Object.prototype.hasOwnProperty.call(response, "hours")));
					if (estadoResposta === "sem-horarios") {
						horarios[i] = {
							estado: "sem-horarios", conhecido: false, segmentos: [], valor: "", pendente: false, consultado: true
						};
						atualizarCampoHoras(i);
						requisicoesHorarios[i] = null;
						resolve();
						return;
					}
					var segmentosReconhecidos = [];
					try {
						segmentosReconhecidos = lerHorasReconhecidasApi(horasResposta);
					} catch (erroParcial) {
						debugLog("⚠️ Horários reconhecidos parcialmente para o local " + (i + 1) + ":", erroParcial.message);
					}
					horarios[i] = { estado: estadoResposta, conhecido: false, segmentos: segmentosReconhecidos,
						valor: serializarHoras(segmentosReconhecidos), pendente: false,
						consultado: true,
						detalhes: detalhesHorasApi(horasResposta),
						erro: estadoResposta === "desconhecido" ? "Horários não retornados pela API" : error.message,
						descricao: descricao.length ? descricao : (horarios[i] && horarios[i].descricao) };
					atualizarCampoHoras(i);
					console.warn("⚠️ Horários não interpretáveis para o local " + (i + 1) + ":", error.message);
				}
				requisicoesHorarios[i] = null;
				resolve();
			},
			error: function(mensagem) {
				if (requisicoesHorarios[i] === requisicao) {
					var anterior = horarios[i];
					horarios[i] = {
						estado: anterior && anterior.estado === "nao-interpretavel" ? "nao-interpretavel" : "desconhecido",
						conhecido: false, segmentos: anterior && anterior.segmentos || [],
						valor: anterior && anterior.valor || "", pendente: false, consultado: true,
						erro: mensagem, descricao: anterior && anterior.descricao
					};
					atualizarCampoHoras(i);
					requisicoesHorarios[i] = null;
				}
				console.warn("⚠️ " + mensagem + " Local " + (i + 1) + ".");
				resolve();
			}
		});
	});
	return requisicao.promessa;
}

function statusHoras(mensagem, tipo) {
	var status = dojo.byId("hoursStatus");
	status.textContent = mensagem;
	status.className = "chain-search-status" + (tipo ? " is-" + tipo : "");
}

function diasSelecionadosHoras() {
	return Array.from(document.querySelectorAll('#hoursEditTab [data-hours-day][aria-pressed="true"]')).map(function(input) {
		return Number(input.getAttribute("data-hours-day"));
	});
}

function partesHorarioEditor(texto) {
	var valor = texto.trim();
	if (!/^\d{1,4}$|^\d{1,2}:\d{0,2}$/.test(valor)) return null;
	if (valor.indexOf(":") !== -1) {
		var partes = valor.split(":");
		return { hora: Number(partes[0]), minutos: partes[1] };
	}
	if (valor.length === 1) return { hora: Number(valor), minutos: "" };
	var tamanhoHora = Number(valor.slice(0, 2)) <= 24 ? 2 : 1;
	return { hora: Number(valor.slice(0, tamanhoHora)), minutos: valor.slice(tamanhoHora) };
}

function sugestoesHorarioEditor(texto, fim) {
	var partes = partesHorarioEditor(texto);
	if (!partes) return [];
	var horas = [partes.hora], valor = texto.trim();
	if (/^\d$/.test(valor)) {
		for (var hora = 0; hora <= 23; hora++)
			if (String(hora).length === 2 && String(hora).charAt(0) === valor && hora !== partes.hora)
				horas.push(hora);
	}
	var minutos = partes.minutos.length === 0 ? ["00", "30"] :
		partes.minutos.length === 1 ? [partes.minutos + "0", partes.minutos + "5"] : [partes.minutos];
	var resultado = [];
	horas.forEach(function(hora) {
		minutos.forEach(function(minuto) {
			if (hora <= 23 && Number(minuto) <= 59 || fim && hora === 24 && minuto === "00")
				resultado.push(addZero(hora) + ":" + minuto);
		});
	});
	return resultado;
}

function lerHorarioEditor(texto, fim) {
	var partes = partesHorarioEditor(texto);
	if (!partes) throw new Error("Informe um horário válido em Abre e Fecha.");
	var minuto = partes.minutos.length === 0 ? "00" :
		partes.minutos.length === 1 ? partes.minutos + "0" : partes.minutos;
	var valor = addZero(partes.hora) + minuto;
	minutosHoras(valor, fim);
	return valor;
}

function inicializarEditorHoras() {
	// SimpleTextarea recria o elemento e descarta o placeholder nativo.
	dojo.byId("hoursPasteNew").setAttribute("placeholder", "seg-sex 08:00-12:00, 13:00-22:00");
	var grupoDias = document.querySelector("#hoursEditTab .hours-editor-days");
	grupoDias.id = "hoursDays";
	document.querySelectorAll('#hoursEditTab [data-hours-day]').forEach(function(botao) {
		botao.addEventListener("click", function(event) {
			if (botao.disabled) return;
			var dia = Number(botao.getAttribute("data-hours-day"));
			var estado = botao.getAttribute("aria-pressed") !== "true";
			var ancora = horasDialogo.ancoraDia;
			if (!event.shiftKey || ancora == null) {
				horasDialogo.ancoraDia = dia;
				botao.setAttribute("aria-pressed", String(estado));
				return;
			}
			var inicio = Math.min(ancora, dia), fim = Math.max(ancora, dia);
			var elegiveis = 0;
			document.querySelectorAll('#hoursEditTab [data-hours-day]').forEach(function(outro) {
				var numero = Number(outro.getAttribute("data-hours-day"));
				if (!outro.disabled && numero >= inicio && numero <= fim) {
					elegiveis++;
					outro.setAttribute("aria-pressed", String(estado));
				}
			});
			if (inicio !== fim && elegiveis > 1) destroyTooltip("hoursDays");
		});
	});
	var inputs = [dojo.byId("hoursEditStart"), dojo.byId("hoursEditEnd")];
	var lista = document.createElement("div"), ativo = null, indice = -1;
	lista.id = "hoursTimeSuggestions";
	lista.className = "chain-search-results visual-results-list";
	lista.setAttribute("role", "listbox");
	lista.setAttribute("aria-label", "Sugestões de horário");
	lista.style.cssText = "display:none; position:absolute; z-index:2000; box-sizing:border-box; max-width:calc(100vw - 16px); max-height:180px; margin:0;";
	document.body.appendChild(lista);
	function fechar() {
		lista.style.display = "none";
		if (ativo) {
			ativo.setAttribute("aria-expanded", "false");
			ativo.removeAttribute("aria-activedescendant");
		}
		indice = -1;
	}
	function posicionar() {
		if (!ativo || lista.style.display === "none") return;
		var rect = dijit.byId(ativo.id).domNode.getBoundingClientRect();
		var largura = Math.min(rect.width, Math.max(0, window.innerWidth - 16));
		lista.style.width = largura + "px";
		lista.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - largura - 8)) + window.pageXOffset + "px";
		lista.style.maxHeight = "180px";
		var altura = lista.offsetHeight;
		var espacoAbaixo = Math.max(0, window.innerHeight - rect.bottom - 8);
		var espacoAcima = Math.max(0, rect.top - 8);
		var abaixo = altura <= espacoAbaixo || espacoAbaixo >= espacoAcima;
		lista.style.maxHeight = Math.min(180, abaixo ? espacoAbaixo : espacoAcima) + "px";
		altura = lista.offsetHeight;
		var topo = abaixo ? rect.bottom : rect.top - altura;
		lista.style.top = topo + window.pageYOffset + "px";
	}
	function escolher(valor) {
		ativo.value = valor;
		fechar();
		ativo.focus();
	}
	function atualizar(aoFocar) {
		var opcoes = sugestoesHorarioEditor(ativo.value, ativo.id === "hoursEditEnd");
		if (aoFocar && /^\d{2}:\d{2}$/.test(ativo.value.trim()))
			opcoes = opcoes.filter(function(opcao) { return opcao !== ativo.value.trim(); });
		lista.textContent = "";
		indice = -1;
		ativo.removeAttribute("aria-activedescendant");
		if (!opcoes.length) { fechar(); return; }
		opcoes.forEach(function(valor, i) {
			var opcao = document.createElement("button");
			opcao.type = "button";
			opcao.id = "hoursTimeSuggestion" + i;
			opcao.className = "chain-search-result-item visual-result-item";
			opcao.setAttribute("role", "option");
			opcao.setAttribute("aria-selected", "false");
			opcao.textContent = valor;
			opcao.addEventListener("mousedown", function(event) { event.preventDefault(); });
			opcao.addEventListener("click", function() { escolher(valor); });
			lista.appendChild(opcao);
		});
		lista.style.display = "block";
		ativo.setAttribute("aria-expanded", "true");
		posicionar();
	}
	inputs.forEach(function(input) {
		input.setAttribute("role", "combobox");
		input.setAttribute("aria-autocomplete", "list");
		input.setAttribute("aria-controls", lista.id);
		input.setAttribute("aria-expanded", "false");
		input.addEventListener("focus", function() {
			if (ativo !== input) fechar();
			ativo = input;
			if (input.value) atualizar(true);
		});
		input.addEventListener("input", function() { ativo = input; atualizar(false); });
		input.addEventListener("blur", function() {
			var valor = input.value.trim();
			if (valor && !/^\d{2}:\d{2}$/.test(valor)) {
				var opcoes = sugestoesHorarioEditor(valor, input.id === "hoursEditEnd");
				if (opcoes.length) dijit.byId(input.id).set("value", opcoes[0], false);
			}
		});
		input.addEventListener("keydown", function(event) {
			var opcoes = lista.querySelectorAll('[role="option"]');
			if (lista.style.display === "none" || !opcoes.length) return;
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				event.preventDefault();
				if (indice >= 0) opcoes[indice].setAttribute("aria-selected", "false");
				indice = event.key === "ArrowDown" ? (indice + 1) % opcoes.length :
					(indice < 0 ? opcoes.length - 1 : (indice + opcoes.length - 1) % opcoes.length);
				opcoes[indice].setAttribute("aria-selected", "true");
				input.setAttribute("aria-activedescendant", opcoes[indice].id);
				opcoes[indice].scrollIntoView({ block: "nearest" });
			} else if (event.key === "Enter" && indice >= 0) {
				event.preventDefault();
				event.stopPropagation();
				escolher(opcoes[indice].textContent);
			}
		});
	});
	document.addEventListener("focusin", function(event) {
		if (inputs.indexOf(event.target) === -1 && !lista.contains(event.target)) fechar();
	});
	document.addEventListener("click", function(event) {
		if (inputs.indexOf(event.target) === -1 && !lista.contains(event.target)) fechar();
	});
	window.addEventListener("scroll", posicionar, true);
	window.addEventListener("resize", posicionar);
	fsqRegistrarMenuEscape(lista, function() { return ativo; }, fechar);
}
dojo.addOnLoad(inicializarEditorHoras);

function segmentosDiasHoras(dias) {
	return Object.keys(dias).reduce(function(todos, dia) { return todos.concat(dias[dia]); }, []);
}

function formatarIntervaloHoras(s) {
	if (s.inicio === "0000" && ["+0000", "2359", "2400"].indexOf(s.fim) !== -1)
		return (s.label ? s.label + ": " : "") + "24 horas";
	var intervalo = s.inicio.slice(0, 2) + ":" + s.inicio.slice(2) + "–" +
		(s.fim.charAt(0) === "+" ? s.fim.slice(1, 3) + ":" + s.fim.slice(3) + " (dia seguinte)" :
			s.fim.slice(0, 2) + ":" + s.fim.slice(2));
	return s.label ? s.label + ": " + intervalo : intervalo;
}

function mesmaHora(a, b) {
	return a.dia === b.dia && a.inicio === b.inicio && a.fim === b.fim && a.label === b.label;
}

function preservarSegmentoHora(s, dias) {
	if (!Object.prototype.hasOwnProperty.call(dias, s.dia)) return true;
	var alteracoes = dias[s.dia];
	return alteracoes.length > 0 && (s.label || alteracoes.every(function(item) { return item.label; }));
}

function itensPropostaHoras() {
	var itens = [];
	(horasDialogo.referencia || []).forEach(function(s) {
		if (!horasDialogo.removerTudo &&
			preservarSegmentoHora(s, horasDialogo.dias) &&
			!horasDialogo.removidos.some(function(r) { return mesmaHora(r, s); }))
			itens.push({ segmento: s, origem: "existente" });
	});
	Object.keys(horasDialogo.dias).sort().forEach(function(dia) {
		var intervalos = horasDialogo.dias[dia];
		(intervalos.length ? intervalos : [null]).forEach(function(s) {
			itens.push({ segmento: s || { dia: Number(dia) }, origem: "alteracao" });
		});
	});
	return itens.sort(function(a, b) {
		return a.segmento.dia - b.segmento.dia ||
			compararIntervalosHorasExibicao(a.segmento, b.segmento);
	});
}

function removerItemHora(item) {
	var s = item.segmento;
	if (item.origem === "existente") {
		horasDialogo.removidos.push(s);
	} else if (!s.inicio) {
		delete horasDialogo.dias[s.dia];
	} else {
		var restantes = horasDialogo.dias[s.dia].filter(function(outro) { return !mesmaHora(outro, s); });
		if (restantes.length) horasDialogo.dias[s.dia] = restantes;
		else delete horasDialogo.dias[s.dia];
	}
}

function desenharHoras() {
	var container = dojo.byId("hoursContainer");
	container.textContent = "";
	var itens = itensPropostaHoras();
	var grupos = [];
	itens.forEach(function(item) {
		var s = item.segmento;
		var grupo = grupos.find(function(g) {
			return g.inicio === s.inicio && g.fim === s.fim && g.label === s.label;
		});
		if (!grupo) {
			grupo = { inicio: s.inicio, fim: s.fim, label: s.label, itens: [] };
			grupos.push(grupo);
		}
		grupo.itens.push(item);
	});
	grupos.forEach(function(grupo) {
		var primeiro = grupo.itens[0].segmento;
		var nome = formatarNomeDiasHoras(grupo.itens.map(function(item) { return item.segmento.dia; }), false);
		var texto = primeiro.inicio ? formatarIntervaloHoras(primeiro) : "Fechado";
		var linha = document.createElement("div");
		linha.className = "categoria selected-item";
		var dias = document.createElement("span"), intervalo = document.createElement("span");
		dias.className = "selected-item-name hours-days";
		dias.textContent = nome;
		intervalo.className = "hours-time";
		intervalo.textContent = texto;
		var remover = document.createElement("button");
		remover.type = "button";
		remover.className = "selected-item-remove";
		remover.textContent = "×";
		remover.disabled = Boolean(horasDialogo.modo24);
		remover.setAttribute("aria-label", "Remover " + nome + " " + texto);
		remover.onclick = function() {
			grupo.itens.forEach(removerItemHora);
			desenharHoras();
			statusHoras("Horário removido da proposta.", "success");
		};
		linha.appendChild(dias);
		linha.appendChild(intervalo);
		linha.appendChild(remover);
		container.appendChild(linha);
	});
	if (!itens.length) {
		var vazio = document.createElement("span");
		vazio.className = "hours-selection-empty";
		vazio.textContent = horasDialogo.referenciaDescricao || "Nenhum horário comum ou configurado.";
		container.appendChild(vazio);
	}
}

function horarioNaoConfirmado(horario) {
	return !horario || (!horario.conhecido && horario.estado !== "sem-horarios" &&
		!(horario.pendente && !horario.valor.trim()));
}

function alvoIndividualHorasElegivel(i) {
	var form = document.forms[i];
	var campo = form && form.elements.namedItem("hours");
	var selecao = form && form.elements.namedItem("selecao");
	return Boolean(campo && !campo.disabled && !campo.readOnly && selecao && !selecao.disabled);
}

function atualizarEscopoHoras() {
	if (!horasDialogo.aberto) return;
	var todos = dijit.byId("editAllHoursCheckbox").get("checked");
	var alvos = Array.from(dojo.query("input[name=selecao]")).map(function(input, i) {
		var selecionado = horasDialogo.alvoIndividual == null ? input.checked : i === horasDialogo.alvoIndividual;
		return !input.disabled && (todos || selecionado) &&
			(horasDialogo.alvoIndividual == null || alvoIndividualHorasElegivel(i)) ? i : -1;
	}).filter(function(i) { return i >= 0; });
	horasDialogo.alvos = alvos;
	horasDialogo.referencia = [];
	horasDialogo.referenciaDescricao = "";
	horasDialogo.carregando = true;
	var geracao = ++horasDialogo.geracao;
	desenharHoras();
	dijit.byId("applyHoursButton").set("disabled", true);
	if (!alvos.length) {
		horasDialogo.carregando = false;
		statusHoras("Selecione locais ou marque a opção para aplicar a todos.");
		return;
	}
	statusHoras("Carregando horários existentes...");
	var token = getOauthToken();
	if (!token) { handleMissingOauthToken("carregar horários"); return; }
	Promise.all(alvos.map(function(i) { return carregarHorarioVenue(i, token); })).then(function() {
		if (geracao !== horasDialogo.geracao) return;
		var naoConfirmados = alvos.filter(function(i) {
			return horarioNaoConfirmado(horarios[i]);
		});
		if (alvos.length === 1 && naoConfirmados.length && horarios[alvos[0]])
			horasDialogo.referenciaDescricao = (horarios[alvos[0]].descricao || []).join("; ") ||
				horarios[alvos[0]].erro || "Horários indisponíveis.";
		if (!naoConfirmados.length) {
			var primeiro = horarios[alvos[0]];
			var valor = serializarHoras(primeiro.segmentos);
			if (alvos.every(function(i) { return serializarHoras(horarios[i].segmentos) === valor; }))
				horasDialogo.referencia = primeiro.segmentos.slice();
		}
		horasDialogo.carregando = false;
		desenharHoras();
		statusHoras(naoConfirmados.length ? "Alguns horários não puderam ser confirmados; será solicitada confirmação antes da substituição." : "Configure os dias que deseja alterar.");
		dijit.byId("applyHoursButton").set("disabled", false);
	});
}

function alternarModoHoras(colar) {
	if (typeof colar !== "boolean") colar = dojo.byId("hoursPasteTab").hidden;
	dojo.byId("hoursEditTab").hidden = colar;
	dojo.byId("hoursPasteTab").hidden = !colar;
	dojo.byId("hoursManualActions").hidden = colar;
	dojo.byId("hoursPasteActions").hidden = !colar;
	dojo.byId("hoursModeToggle").textContent = colar ? "Voltar a adicionar os horários manualmente." :
		"Alternar para o modo de copiar e colar os horários.";
}

function limparRascunhoHoras() {
	document.querySelectorAll('#hoursEditTab [data-hours-day]').forEach(function(botao) {
		botao.setAttribute("aria-pressed", "false");
	});
	horasDialogo.ancoraDia = null;
	var campos = dojo.byId("hoursPasteTab").hidden ? ["hoursEditStart", "hoursEditEnd"] : ["hoursPasteNew"];
	campos.forEach(function(id) { dijit.byId(id).set("value", ""); });
}

function abrirEditorHoras(indice) {
	var individual = typeof indice === "number";
	if (individual && !alvoIndividualHorasElegivel(indice)) {
		console.warn("⚠️ Não é possível editar as horas deste local.");
		return;
	}
	var selecionadas = dojo.query("input[name=selecao]:checked").length > 0;
	horasDialogo = { dias: {}, removidos: [], removerTudo: false, referencia: [], alvos: [], aberto: false,
		alvoIndividual: individual ? indice : null, ancoraDia: null, geracao: horasDialogo.geracao + 1 };
	createTooltip("hoursDays",
		"<span style=\"font-size: 12px\">Utilize a tecla <b>Shift</b> para selecionar<br>um intervalo de dias.</span>",
		["above"]);
	document.querySelectorAll('#hoursEditTab [data-hours-day]').forEach(function(botao) { botao.setAttribute("aria-pressed", "false"); });
	["hoursEditStart", "hoursEditEnd", "hoursEditLabel", "hoursPasteNew"].forEach(function(id) { dijit.byId(id).set("value", ""); });
	dijit.byId("hoursEditAlwaysOpen").set("checked", false, false);
	atualizarControlesHoras24(false);
	alternarModoHoras(false);
	dijit.byId("editAllHoursCheckbox").set("checked", !individual && !selecionadas);
	horasDialogo.aberto = true;
	dijit.byId("dlg_hours").show();
	atualizarEscopoHoras();
}

function adicionarIntervaloHoras() {
	try {
		var dias = diasSelecionadosHoras();
		if (!dias.length)
			throw new Error("Selecione dias e informe os dois horários.");
		var inicioTexto = lerHorarioEditor(dojo.byId("hoursEditStart").value, false);
		var fimTexto = lerHorarioEditor(dojo.byId("hoursEditEnd").value, true);
		if (minutosHoras(fimTexto, true) <= minutosHoras(inicioTexto, false))
			fimTexto = fimTexto === "0000" ? "2400" : "+" + fimTexto;
		var label = dojo.byId("hoursEditLabel").value.trim();
		if (/[,;\r\n]/.test(label))
			throw new Error("O rótulo não pode conter vírgulas, ponto e vírgula ou quebras de linha.");
		var novo = Object.assign({}, horasDialogo.dias);
		dias.forEach(function(dia) {
			var segmento = { dia: dia, inicio: inicioTexto, fim: fimTexto };
			if (label) segmento.label = label;
			novo[dia] = (novo[dia] || []).concat(segmento);
		});
		validarSegmentosHoras(segmentosDiasHoras(novo));
		horasDialogo.dias = novo;
		horasDialogo.removerTudo = false;
		desenharHoras();
		statusHoras("Intervalo adicionado.", "success");
	} catch (error) { statusHoras(error.message, "error"); }
}

function fecharDiasHoras() {
	var dias = diasSelecionadosHoras();
	if (!dias.length) { statusHoras("Selecione os dias que estarão fechados.", "error"); return; }
	dias.forEach(function(dia) { horasDialogo.dias[dia] = []; });
	horasDialogo.removerTudo = false;
	desenharHoras();
	statusHoras("Dias marcados como fechados.", "success");
}

function atualizarControlesHoras24(ativo) {
	document.querySelectorAll('#hoursEditTab [data-hours-day]').forEach(function(input) {
		input.disabled = ativo;
	});
	["hoursEditStart", "hoursEditEnd", "hoursEditLabel", "hoursPasteNew", "hoursEditAdd", "hoursEditCloseDays", "hoursPasteNewButton"].forEach(function(id) {
		dijit.byId(id).set("disabled", ativo);
	});
	["hoursEditAdd", "hoursPasteNewButton"].forEach(function(id) {
		dijit.byId(id).titleNode.setAttribute("aria-disabled", String(ativo));
	});
}

function alternarHoras24(ativo) {
	if (!horasDialogo.aberto) return;
	if (ativo) {
		horasDialogo.antes24 = {
			dias: horasDialogo.dias,
			removidos: horasDialogo.removidos,
			removerTudo: horasDialogo.removerTudo
		};
		horasDialogo.modo24 = true;
		horasDialogo.dias = {};
		horasDialogo.removidos = [];
		horasDialogo.removerTudo = true;
		for (var dia = 1; dia <= 7; dia++)
			horasDialogo.dias[dia] = [{ dia: dia, inicio: "0000", fim: "2400" }];
	} else if (horasDialogo.antes24) {
		horasDialogo.dias = horasDialogo.antes24.dias;
		horasDialogo.removidos = horasDialogo.antes24.removidos;
		horasDialogo.removerTudo = horasDialogo.antes24.removerTudo;
		horasDialogo.modo24 = false;
		delete horasDialogo.antes24;
	}
	atualizarControlesHoras24(ativo);
	desenharHoras();
	statusHoras(ativo ? "Funcionamento 24 horas todos os dias." : "Proposta anterior restaurada.", "success");
}

function colarHoras() {
	try {
		var texto = dojo.byId("hoursPasteNew").value;
		if (texto.trim() === ":") {
			horasDialogo.dias = {};
			horasDialogo.removidos = [];
			horasDialogo.removerTudo = true;
			desenharHoras();
			statusHoras("Remoção de todos os horários configurada.", "success");
			return;
		}
		var segmentos = lerTextoHorasColados(texto), dias = {};
		segmentos.forEach(function(s) { (dias[s.dia] || (dias[s.dia] = [])).push(s); });
		horasDialogo.dias = dias;
		horasDialogo.removerTudo = false;
		desenharHoras();
		statusHoras("Horários importados. Confira antes de aplicar.", "success");
	} catch (error) { statusHoras(error.message, "error"); }
}

async function aplicarHoras() {
	try {
		if (horasDialogo.carregando || !horasDialogo.alvos.length)
			throw new Error("Selecione locais ou marque a opção para aplicar a todos e aguarde o carregamento.");
		if (horasDialogo.alvoIndividual != null && horasDialogo.alvos.some(function(i) { return !alvoIndividualHorasElegivel(i); }))
			throw new Error("Um dos locais não está mais disponível para editar horas.");
		var dias = Object.keys(horasDialogo.dias);
		if (!dias.length && !horasDialogo.removidos.length && !horasDialogo.removerTudo)
			throw new Error("Configure ao menos um dia.");
		var novas = horasDialogo.alvos.map(function(i) {
			var atual = horarios[i];
			var preservados = atual && atual.conhecido && !horasDialogo.removerTudo ? atual.segmentos.filter(function(s) {
				return preservarSegmentoHora(s, horasDialogo.dias) &&
					!horasDialogo.removidos.some(function(r) { return mesmaHora(r, s); });
			}) : [];
			var segmentos = preservados.concat(segmentosDiasHoras(horasDialogo.dias));
			return { i: i, segmentos: segmentos, valor: segmentos.length ? serializarHoras(segmentos) : ":" };
		});
		var naoConfirmados = novas.filter(function(novo) {
			return horarioNaoConfirmado(horarios[novo.i]);
		});
		var avisos24 = [];
		if (horasDialogo.modo24) {
			var conhecidos = horasDialogo.alvos.map(function(i) { return horarios[i]; }).filter(function(h) {
				return !horarioNaoConfirmado(h);
			});
			if (conhecidos.some(function(h) { return h.segmentos.some(function(s) { return s.label; }); }))
				avisos24.push("A opção 24/7 removerá rótulos existentes.");
			if (conhecidos.length > 1 && conhecidos.some(function(h) {
				return serializarHoras(h.segmentos) !== serializarHoras(conhecidos[0].segmentos);
			}))
				avisos24.push("A opção 24/7 substituirá agendas diferentes.");
		}
		if (naoConfirmados.length || avisos24.length) {
			var naoInterpretaveis = naoConfirmados.filter(function(novo) {
				return horarios[novo.i] && horarios[novo.i].estado === "nao-interpretavel";
			});
			var desconhecidos = naoConfirmados.filter(function(novo) {
				return !horarios[novo.i] || horarios[novo.i].estado !== "nao-interpretavel";
			});
			var mensagens = avisos24.slice();
			function descreverLocais(lista) {
				return lista.map(function(novo) { return document.forms[novo.i]["venue"].value; }).join(", ");
			}
			if (naoInterpretaveis.length) {
				var artigoLocais = naoInterpretaveis.length === 1 ? "do local " : "dos locais ";
				mensagens.push("Os horários existentes " + artigoLocais + descreverLocais(naoInterpretaveis) + " não puderam ser lidos.");
			}
			if (desconhecidos.length) {
				var artigoDesconhecidos = desconhecidos.length === 1 ? "do local " : "dos locais ";
				mensagens.push("Os horários " + artigoDesconhecidos + descreverLocais(desconhecidos) + " não foram retornados.");
			}
			mensagens.push("A substituição integral pode apagar horários existentes.");
			if (!window.sessionManager || typeof window.sessionManager.showDialog !== "function") {
				statusHoras("Não foi possível confirmar a substituição. Nenhuma alteração foi aplicada.", "error");
				return;
			}
			var confirmar = await window.sessionManager.showDialog({
				title: "Confirmar substituição de horários",
				message: mensagens.join(" "),
				confirmText: "Continuar",
				cancelText: "Cancelar",
				confirmVariant: "warning"
			});
			if (!confirmar) return;
		}
		novas.forEach(function(novo) {
			var anterior = horarios[novo.i];
			if (anterior && anterior.estado === "sem-horarios" && !novo.segmentos.length) return;
			if (anterior && anterior.conhecido && anterior.valor === novo.valor) return;
			horarios[novo.i] = {
				estado: novo.segmentos.length ? "conhecido" : "sem-horarios",
				conhecido: true,
				segmentos: novo.segmentos,
				valor: novo.valor,
				pendente: true
			};
			atualizarCampoHoras(novo.i);
			marcarLinhaEditada(novo.i);
			dojo.byId("result" + novo.i).innerHTML = "";
		});
		dijit.byId("dlg_hours").hide();
	} catch (error) { statusHoras(error.message, "error"); }
}

function xmlhttpRequest(metodo, endpoint, acao, dados, i, callbacks) {
	var xmlhttp = new XMLHttpRequest();
	var item = "result" + i;
	var imagem, dica;
	var requestSettled = false;
	//var acao = /[^/]*$/.exec(endpoint)[0];
	xmlhttp.onreadystatechange = function() {
		if (xmlhttp.readyState == 4 && !requestSettled) {
			requestSettled = true;
			try {
				var resposta = JSON.parse(xmlhttp.responseText);
			} catch(e) {
				if (acao === "hours" && callbacks) {
					clearTimeout(xmlhttpTimeout);
					callbacks.error("Resposta de horários inválida.");
				} else if (acao === "edit" && horarios[i] && horarios[i].pendente) {
					clearTimeout(xmlhttpTimeout);
					totalTimeout++;
					atualizarFalhas(metodo, i, acao, true);
					failedRequests[i] = {metodo: metodo, endpoint: endpoint, acao: acao, dados: dados};
					atualizarDicaResultado(item, "<img src='img/erro.png' onclick='retryRequest(" + i + ")' style='cursor: pointer;' alt='Resposta inválida'>", "Resposta inválida ao salvar horários.");
				} else {
					requestSettled = false;
				}
				return false;
			}
			if (acao === "hours" && callbacks) {
				clearTimeout(xmlhttpTimeout);
				if (xmlhttp.status === 200 && resposta.meta && resposta.meta.code === 200 && resposta.response) {
					callbacks.success(resposta.response);
				} else {
					callbacks.error("Não foi possível carregar os horários (HTTP " + xmlhttp.status + ").");
				}
				return;
			}
			var edicaoHoras = acao === "edit" && horarios[i] && horarios[i].pendente;
			var respostaInconclusivaHoras = edicaoHoras && (!resposta || !resposta.meta || resposta.meta.code !== 200 ||
				!resposta.response || !Array.isArray(resposta.response.woes) ||
				!resposta.response.woes.every(function(woe) { return woe && typeof woe === "object" && !Array.isArray(woe); }));
			/*** O erro {"meta":{"code":400,"errorType":"param_error","errorDetail":"Must start with http:\/\/"}} é um bug da API que ocorre quando o campo url é enviado em branco. Mas mesmo dando erro, a venue é corretamente editada. ***/
			if (!respostaInconclusivaHoras && ((xmlhttp.status == 200) || ((xmlhttp.status == 400) && (resposta.meta.errorType == "param_error") && (resposta.meta.errorDetail == "Must start with http:\/\/")))) {
				clearTimeout(xmlhttpTimeout);

				// Remove indicador visual de erro em caso de sucesso
				var linhaElement = dojo.byId("linha" + i);
				if (linhaElement) {
					dojo.removeClass(linhaElement, "error");
				}

				if (metodo == "POST") {
					imagem = "<img src='img/ok.png' alt='Operação concluída com sucesso' style='vertical-align: middle;'>";
					totalProgresso++;
					if (acao == "edit") {
						if (edicaoHoras) {
							horarios[i].pendente = false;
							delete failedRequests[i];
						}
						dojo.byId("info" + i).innerHTML = dojo.byId("info" + i).innerHTML.replace(/%0A/gi, "");
						var dicaVenue = atualizarDicaVenue(i);
						createTooltip("venLnk" + i, dicaVenue);
						categorias[i].ids = document.forms[i]["categoryId"].value;
						categorias[i].nomes = document.forms[i]["categoryName"].value;
						categorias[i].icones = document.forms[i]["categoryIcon"].value;
						if (redes[i] && document.forms[i]["venueChainId"]) atualizarCamposRedes(i);
						if (venuellOriginais[i] != document.forms[i]["venuell"].value)
							venuellOriginais[i] = document.forms[i]["venuell"].value;
						dica = "<span style=\"font-size: 12px\">Editada com sucesso</span>";
						atualizarEditadas(i, false);
						var campoRedesRelatorio = /** @type {HTMLInputElement|null} */ (document.getElementById("chna" + i));
						var redesRelatorio = window.appBootstrap && window.appBootstrap.editChains && campoRedesRelatorio
							? obterItensRede(redes[i]).map(function(item) { return item.name; }).join(", ")
							: "";
						var campoNomeRelatorio = /** @type {HTMLInputElement|null} */ (document.forms[i].elements.namedItem("name"));
						relatorio.push(new Array(campoNomeRelatorio ? campoNomeRelatorio.value : "", "editada", getDataHora(), document.forms[i]["venue"].value, dojo.byId("cna" + i).value, dijit.byId("textareaComment").value, redesRelatorio));
						dijit.byId("menuItemExportarRelatorio").setAttribute("disabled", false);
					} else if (acao == "flag") {
						dica = "<span style=\"font-size: 12px\">Sinalizada com sucesso</span>";
						var problema = dojo.queryToObject(dados).problem;
						if ((problema != "public") && (problema != "private") && (problema != "not_closed") && (problema != "un_delete"))
							desabilitarLinha(i);
						atualizarSinalizadas(i, false);
						relatorio.push(new Array(document.forms[i]["name"].value, "sinalizada", getDataHora(), document.forms[i]["venue"].value, categorias[i].nomes, dijit.byId("textareaComment").value));
						dijit.byId("menuItemExportarRelatorio").setAttribute("disabled", false);
					}
					atualizarDicaResultado(item, imagem, dica);
				} else if ((metodo == "GET") && (acao == "reload") && (resposta.response.venue != undefined)) {
					// Ação de reload - atualiza venue individual
					atualizarTabela(resposta.response.venue, i);
					debugInfo("✅ Venue " + (i + 1) + " recarregada com sucesso!");
				} else if ((metodo == "GET") && (acao == "load") && (resposta.response.venue != undefined)) {
					// Ação de load normal
					atualizarTabela(resposta.response.venue, i);
				} else if ((metodo == "GET") && (resposta.response.categories == undefined) && (resposta.response.venue != undefined)) {
					// Fallback para carregamento sem especificar ação
					atualizarTabela(resposta.response.venue, i);
				} else if (resposta.response.categories != undefined) {
					montarArvore(resposta);
					debugInfo("Categorias recuperadas!");
					localStorage.setItem(fsqObterChaveCategorias(), JSON.stringify(resposta));
					var d = new Date();
					d.setHours(0, 0, 0, 0);
					dojo.cookie(fsqObterCookieCategorias(), d, { expires: 1 });
				}
			} else {
				clearTimeout(xmlhttpTimeout);
				if (edicaoHoras) totalTimeout++;
				atualizarFalhas(metodo, i, acao, !!edicaoHoras);
				failedRequests[i] = {metodo: metodo, endpoint: endpoint, acao: acao, dados: dados};
				var errorImg = "<img src='img/erro.png' onclick='retryRequest(" + i + ")' style='cursor: pointer;'";
				if (!resposta || typeof resposta !== "object") resposta = {};
				if (!resposta.meta) resposta.meta = {};
				switch (xmlhttp.status) {
				case 200:
					imagem = errorImg + " alt='Resposta inconclusiva ao salvar horários'>";
					dica = "<span style=\"font-size: 12px\">Não foi possível confirmar a edição de horários. Verifique o histórico antes de tentar novamente.</span>";
					break;
				case 400:
					imagem = errorImg + " alt='Erro 400: Bad Request, Tipo: " + resposta.meta.errorType + ", Detalhe: " + resposta.meta.errorDetail + "'>";
					dica = "<span style=\"font-size: 12px\">Erro 400: Bad Request, Tipo: " + resposta.meta.errorType + ",<br>Detalhe: " + resposta.meta.errorDetail + "</span>";
					break;
				case 401:
					imagem = errorImg + " alt='Erro 401: Unauthorized, Tipo: " + resposta.meta.errorType + ", Detalhe: " + resposta.meta.errorDetail + "'>";
					dica = "<span style=\"font-size: 12px\">Erro 401: Unauthorized, Tipo: " + resposta.meta.errorType + ",<br>Detalhe: " + resposta.meta.errorDetail + "</span>";
					break;
				case 403:
					imagem = errorImg + " alt='Erro 403: Forbidden, Tipo: " + resposta.meta.errorType + ", Detalhe: " + resposta.meta.errorDetail + "'>";
					dica = "<span style=\"font-size: 12px\">Erro 403: Forbidden, Tipo: " + resposta.meta.errorType + ",<br>Detalhe: " + resposta.meta.errorDetail + "</span>";
					break;
				case 404:
					imagem = errorImg + " alt='Erro 404: Not Found'>";
					dica = "<span style=\"font-size: 12px\">Erro 404: Not Found</span>";
					break;
				case 405:
					imagem = errorImg + " alt='Erro 405: Method Not Allowed'>";
					dica = "<span style=\"font-size: 12px\">Erro 405: Method Not Allowed</span>";
					break;
				case 409:
					imagem  = errorImg + " alt='Erro 409: Conflict'>";
					dica = "<span style=\"font-size: 12px\">Erro 409: Conflict</span>";
					break;
				case 429:
					imagem = errorImg + " alt='Erro 429: limite de requisições'>";
					dica = "<span style=\"font-size: 12px\">Erro 429: limite de requisições. Tente novamente mais tarde.</span>";
					break;
				case 500:
					imagem = errorImg + " alt='Erro 500: Internal Server Error'>";
					dica = "<span style=\"font-size: 12px\">Erro 500: Internal Server Error</span>";
					break;
				case 503:
					imagem = errorImg + " alt='Erro 503: backend read error'>";
					dica = "<span style=\"font-size: 12px\">Erro 503: backend read error</span>";
					break;
				case 504:
					imagem = errorImg + " alt='Erro 504: Gateway Time-out'>";
					dica = "<span style=\"font-size: 12px\">Erro 504: Gateway Time-out</span>";
					break;
				default:
					imagem = errorImg + " alt='Erro desconhecido: " + xmlhttp.status + "'>";
					dica = "<span style=\"font-size: 12px\">Erro desconhecido: " + xmlhttp.status + "</span>";
				} // switch
				atualizarDicaResultado(item, imagem, dica);
			}
		}
	}
	xmlhttp.open(metodo, endpoint, true);
	xmlhttp.setRequestHeader("Content-type", "application/x-www-form-urlencoded");
	xmlhttp.send(dados);
	var xmlhttpTimeout = setTimeout(function ajaxTimeout() {
		if (requestSettled) return;
		requestSettled = true;
		xmlhttp.abort();
		debugInfo(metodo + " (" + i + ")" + " abortado!");
		if (acao === "hours" && callbacks) {
			callbacks.error("Tempo esgotado ao carregar os horários.");
			return;
		}
		if (i != null) {
			totalTimeout++;
			atualizarFalhas(metodo, i, acao, true);
			failedRequests[i] = {metodo: metodo, endpoint: endpoint, acao: acao, dados: dados};
			imagem = "<img src='img/erro.png' onclick='retryRequest(" + i + ")' style='cursor: pointer;' alt='Erro: Request Timed Out'>";
			dica = "<span style=\"font-size: 12px\">Erro: Request Timed Out</span>";
			atualizarDicaResultado(item, imagem, dica);
		}
	}, 60000);
	return false;
}

function Categoria(ids, nomes, icones) {
	this.ids = ids;
	this.nomes = nomes;
	this.icones = icones;
}

function Rede(ids, nomes, logos) {
	this.items = Array.isArray(ids) ? ids.map(function(item) {
		return { id: String(item.id || ""), name: String(item.name || ""), logo: String(item.logo || "") };
	}) : obterItensRede({ ids: ids || "", nomes: nomes || "", logos: logos || "" });
	Object.defineProperty(this, "ids", {
		enumerable: false,
		get: function() { return this.items.map(function(item) { return item.id; }).join(","); }
	});
}

function nomeItemSelecionado(node) {
	if (!node) return "";
	var label = node.querySelector(".selected-item-name");
	return label ? label.textContent.trim() : node.textContent.replace(/,/g, "").trim();
}

function obterIdPrimarioSelecionado(container, ids) {
	if (!container || !ids) return "";
	var items = container.querySelectorAll(".selected-item");
	var idsLista = ids.split(",");
	for (var i = 0; i < items.length; i++) {
		if (items[i].getAttribute("data-primary") === "true") return items[i].getAttribute("data-item-id") || idsLista[i] || "";
	}
	return (items[0] && items[0].getAttribute("data-item-id")) || idsLista[0] || "";
}

function obterItensSelecionadosPrimariaPrimeiro(container, ids, icones) {
	var items = container.querySelectorAll(".selected-item");
	var idsLista = ids ? ids.split(",") : [];
	var iconesLista = icones ? icones.split(",") : [];
	var resultado = { nomes: [], ids: [], icones: [], items: [] };
	var indicePrimario = 0;
	for (var i = 0; i < items.length; i++) {
		var id = items[i].getAttribute("data-item-id") || idsLista[i] || "";
		var icone = items[i].getAttribute("data-item-icon") || iconesLista[i] || "";
		var nome = nomeItemSelecionado(items[i]);
		resultado.nomes.push(nome);
		resultado.ids.push(id);
		resultado.icones.push(icone);
		resultado.items.push({ id: id, name: nome, logo: icone });
		if (items[i].getAttribute("data-primary") === "true") indicePrimario = i;
	}
	if (indicePrimario > 0) {
		resultado.nomes.unshift(resultado.nomes.splice(indicePrimario, 1)[0]);
		resultado.ids.unshift(resultado.ids.splice(indicePrimario, 1)[0]);
		resultado.icones.unshift(resultado.icones.splice(indicePrimario, 1)[0]);
		resultado.items.unshift(resultado.items.splice(indicePrimario, 1)[0]);
	}
	return resultado;
}

function criarItemSelecionado(container, id, index, nome, icone, tipo, adminId, primary) {
	var item = document.createElement("div");
	item.id = id;
	item.className = "categoria selected-item";
	item.setAttribute("data-primary", primary ? "true" : "false");
	item.setAttribute("data-item-id", adminId || "");
	item.setAttribute("data-item-icon", icone || "");

	var image = document.createElement("img");
	image.className = "selected-item-icon";
	image.alt = "";
	image.src = urlLogoRedeSegura(icone);
	image.onerror = function() { this.src = "https://app.foursquare.com/img/categories_v2/none_bg_32.png"; };
	item.appendChild(image);

	var label = document.createElement(tipo === "rede" && adminId ? "a" : "span");
	label.className = "selected-item-name";
	label.textContent = nome;
	if (tipo === "rede" && adminId) {
		label.className += " selected-chain-admin-link";
		label.href = "https://app.foursquare.com/admin/chain/" + encodeURIComponent(adminId);
		label.target = "_blank";
		label.rel = "noopener noreferrer";
		label.addEventListener("click", function(event) { event.stopPropagation(); });
		label.addEventListener("dblclick", function(event) { event.stopPropagation(); });
	}
	item.appendChild(label);

	{
		var actions = document.createElement("div");
		actions.className = "selected-item-actions";
		if (primary) {
			var primaryLabel = document.createElement("span");
			primaryLabel.className = "selected-item-primary";
			primaryLabel.textContent = "Primária";
			actions.appendChild(primaryLabel);
		} else {
			var makePrimaryButton = document.createElement("button");
			makePrimaryButton.type = "button";
			makePrimaryButton.className = "selected-item-primary-action";
			makePrimaryButton.textContent = "Definir como principal";
			makePrimaryButton.addEventListener("click", function(event) {
				event.stopPropagation();
				if (tipo === "categoria") tornarCategoriaPrimaria(index);
				else tornarRedePrimaria(index);
			});
			actions.appendChild(makePrimaryButton);
		}

		var removeButton = document.createElement("button");
		removeButton.type = "button";
		removeButton.className = "selected-item-remove";
		removeButton.setAttribute("aria-label", "Remover " + (tipo === "categoria" ? "categoria " : "rede ") + nome);
		removeButton.title = tipo === "categoria" ? "Remover categoria" : "Remover rede";
		removeButton.innerHTML = "<span aria-hidden=\"true\">&times;</span>";
		removeButton.addEventListener("click", function(event) {
			event.stopPropagation();
			if (tipo === "categoria") removerCategoria(index);
			else removerRede(index);
		});
		actions.appendChild(removeButton);
		item.appendChild(actions);
	}
	container.appendChild(item);
	return item;
}

function atualizarCategorias(nomes, ids, icones, primaryId) {
	var container = dojo.byId("catsContainer");
	for (var tooltipIndex = 1; tooltipIndex <= 3; tooltipIndex++) {
		destroyTooltip("categoria" + tooltipIndex);
	}
	nomes = nomes || [];
	var idsLista = ids ? ids.split(",") : [];
	if (primaryId === undefined) primaryId = obterIdPrimarioSelecionado(container, dojo.byId("catsIds").innerHTML);
	if (idsLista.indexOf(primaryId) === -1) primaryId = idsLista[0] || "";
	var iconesLista = icones ? icones.split(",") : [];
	container.innerHTML = "";
	if (!nomes || nomes.length === 0) {
		container.innerHTML = "<span class='category-selection-empty'>Nenhuma categoria selecionada</span>";
	} else {
		for (var j = 0; j < nomes.length; j++) {
			var categoryIndex = j + 1;
			criarItemSelecionado(container, "categoria" + categoryIndex, categoryIndex, nomes[j], iconesLista[j], "categoria", "", idsLista[j] === primaryId);
		}
	}
	dojo.byId("catsIds").innerHTML = ids || "";
	dojo.byId("catsIcones").innerHTML = icones || "";
	var saveButton = dijit.byId("saveCatsButton");
	if (saveButton) {
		saveButton.set("disabled", !idsLista.some(function(id) { return id !== ""; }));
	}
	atualizarStatusBuscaCategoria("", "");
	//console.log(dojo.byId("catsIcones").innerHTML);
}

function atualizarBuscaCategorias(categoriasArvore) {
	var items = [];
	categoryPaths = {};

	function indexarCategoria(categoria, caminhoAnterior) {
		var caminho = caminhoAnterior.concat(categoria.id);
		categoryPaths[categoria.id] = caminho;
		if (caminhoAnterior.length > 0) {
			items.push({
				id: categoria.id,
				name: categoria.name,
				icon: categoria.icon
			});
		}
		(categoria.children || []).forEach(function(categoriaFilha) {
			indexarCategoria(categoriaFilha, caminho);
		});
	}

	(categoriasArvore || []).forEach(function(categoriaRaiz) {
		indexarCategoria(categoriaRaiz, []);
	});
	items.sort(function(a, b) {
		return a.name.localeCompare(b.name);
	});
	categorySearchItems = items;
}

function obterLlVenueEmEdicao() {
	var indice = parseInt(dojo.byId("venueIndex").innerHTML, 10);
	var form = document.forms[indice];
	var ll = form && form["venuell"] ? form["venuell"].value.replace(/ /g, "") : "";
	return /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(ll) && ll !== "0.0,0.0" ? ll : "";
}

function inicializarBuscaCategorias() {
	if (categorySearchWidget) return;
	var inputWidget = dijit.byId("categorySearchInput");
	var input = inputWidget ? inputWidget.focusNode : dojo.byId("categorySearchInput");
	var results = dojo.byId("categorySearchResults");
	if (!input || !results) return;
	categorySearchWidget = fsqAnexarAutocomplete({
		input: input,
		results: results,
		status: dojo.byId("categorySearchStatus"),
		statusClass: "category-search-status",
		group: "categories",
		getToken: getOauthToken,
		extraParams: function() {
			return {
				ll: obterLlVenueEmEdicao(),
				includePrivateCategories: "true",
				filterTopLevelCats: "false"
			};
		},
		parse: fsqNormalizarCategorias,
		emptyMessage: "Nenhuma categoria encontrada.",
		preserveStatusOnSelect: true,
		onSelect: function(item) {
			processarCategoriaBusca(item.id, item.name, item.icon, true);
			if (inputWidget) inputWidget.set("value", "");
			else input.value = "";
			categorySearchWidget.cancelar();
		}
	});
}

var parentSearchWidget = null;
var parentSearchInput = null;

function obterLlLinha(indice) {
	var form = document.forms[indice];
	var ll = form && form["venuell"] ? form["venuell"].value.replace(/ /g, "") : "";
	return /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(ll) && ll !== "0.0,0.0" ? ll : "";
}

function indiceLinhaDoInput(input) {
	var form = input.form;
	for (var i = 0; i < document.forms.length; i++) {
		if (document.forms[i] === form) return i;
	}
	return -1;
}

function definirParentIdNaLinha(input, id, nome) {
	var widget = dijit.getEnclosingWidget(input);
	if (widget && typeof widget.set === "function") widget.set("value", id);
	else {
		input.value = id;
		if (typeof input.onchange === "function") input.onchange();
	}
	if (nome) {
		input.title = nome;
		nomesParentCache[id] = nome;
	}
}

var nomesParentCache = {};

function obterNomeParent(id, callback) {
	if (nomesParentCache[id]) return callback(nomesParentCache[id]);
	var token = getOauthToken();
	if (!token) return callback(null);
	var xhr = new XMLHttpRequest();
	xhr.open("GET", "https://api.foursquare.com/v2/venues/" + id + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO, true);
	xhr.onreadystatechange = function() {
		if (xhr.readyState !== 4) return;
		var nome = null;
		if (xhr.status === 200) {
			try {
				nome = JSON.parse(xhr.responseText).response.venue.name || null;
			} catch(e) {}
		}
		if (nome) nomesParentCache[id] = nome;
		callback(nome);
	};
	xhr.send();
}

function mostrarDicaParent(input) {
	var id = String(input.value || "").trim();
	if (!/^[0-9a-f]{24}$/i.test(id)) return;
	obterNomeParent(id, function(nome) {
		// Ignora respostas tardias se o foco/mouse já saiu ou o ID mudou
		if (String(input.value || "").trim() !== id) return;
		if (input !== document.activeElement && !input.matches(":hover")) return;
		var rotulo = nome ? escapeTooltipHtml(nome) : "Local não encontrado";
		dijit.showTooltip("<span style=\"font-size: 12px\">" + rotulo + "</span>", input);
	});
}

function inicializarDicaParent() {
	// O campo só é renderizado pelo edit.php quando "Dentro" foi selecionado
	if (!document.querySelector("input[name=parentId][type=text]")) return;
	function alvoParent(event) {
		var alvo = event.target;
		return alvo && alvo.name === "parentId" && alvo.type === "text" ? alvo : null;
	}
	function mostrar(event) {
		var alvo = alvoParent(event);
		if (alvo) mostrarDicaParent(alvo);
	}
	function ocultar(event) {
		var alvo = alvoParent(event);
		if (alvo && alvo !== document.activeElement) dijit.hideTooltip(alvo);
	}
	document.addEventListener("mouseover", mostrar);
	document.addEventListener("focusin", mostrar);
	document.addEventListener("mouseout", ocultar);
	document.addEventListener("focusout", function(event) {
		var alvo = alvoParent(event);
		if (alvo) dijit.hideTooltip(alvo);
	});
	document.addEventListener("input", function(event) {
		var alvo = alvoParent(event);
		if (alvo) dijit.hideTooltip(alvo);
	});
}

dojo.addOnLoad(inicializarDicaParent);

function inicializarBuscaParent() {
	if (parentSearchWidget) return;
	var results = document.createElement("div");
	results.id = "parentSearchResults";
	results.className = "chain-search-results visual-results-list";
	results.style.cssText = "display: none; position: absolute; z-index: 1000; width: 340px; max-height: 320px; overflow-y: auto; background: #fff; border: 1px solid #ccc;";
	var status = document.createElement("div");
	status.id = "parentSearchStatus";
	status.style.cssText = "display: none;";
	document.body.appendChild(results);
	parentSearchWidget = fsqAnexarAutocomplete({
		input: null,
		results: results,
		getToken: getOauthToken,
		group: "",
		minLength: 3,
		onIdOrUrl: function(id) { definirParentIdNaLinha(parentSearchInput, id); },
		extraParams: function() {
			var indice = indiceLinhaDoInput(parentSearchInput);
			return { ll: obterLlLinha(indice), m: "foursquare", group: "unified", isMobile: "false", limit: 20 };
		},
		parse: fsqNormalizarLocais,
		emptyMessage: "Nenhum local encontrado.",
		onSelect: function(item) { definirParentIdNaLinha(parentSearchInput, item.id, item.name); }
	});
	document.addEventListener("input", function(event) {
		var alvo = event.target;
		if (!alvo || alvo.name !== "parentId" || alvo.type !== "text") return;
		parentSearchInput = alvo;
		parentSearchWidget.definirInput(alvo);
		var rect = alvo.getBoundingClientRect();
		results.style.left = (rect.left + window.pageXOffset) + "px";
		results.style.top = (rect.bottom + window.pageYOffset) + "px";
		parentSearchWidget.agendar();
	});
	document.addEventListener("click", function(event) {
		if (!results.contains(event.target) && event.target !== parentSearchInput) parentSearchWidget.limpar();
	});
}

dojo.addOnLoad(inicializarBuscaParent);

function inicializarSugestoesHoras() {
	if (!document.querySelector("input[name=hours][type=text]")) return;
	var larguraDropdown = 250;
	var sugestoes = [
		{ nome: "Horário comercial", linhas: ["Seg–Sex: 08:00–18:00", "Sáb–Dom: Fechado"],
			segmentos: [1, 2, 3, 4, 5].map(function(dia) { return { dia: dia, inicio: "0800", fim: "1800" }; }) },
		{ nome: "Horário administrativo", linhas: ["Seg–Sex: 09:00–12:00, 13:00–17:00", "Sáb: 09:00–13:00, Dom: Fechado"],
			segmentos: [1, 2, 3, 4, 5].reduce(function(todos, dia) {
				return todos.concat([{ dia: dia, inicio: "0900", fim: "1200" }, { dia: dia, inicio: "1300", fim: "1700" }]);
			}, []).concat([{ dia: 6, inicio: "0900", fim: "1300" }]) },
		{ nome: "Shopping Centers", linhas: ["Seg–Sáb: 10:00–22:00", "Dom: 12:00–21:00, Lojas: 14:00–20:00"],
			segmentos: [1, 2, 3, 4, 5, 6].map(function(dia) { return { dia: dia, inicio: "1000", fim: "2200" }; })
				.concat([{ dia: 7, inicio: "1200", fim: "2100" }, { dia: 7, inicio: "1400", fim: "2000", label: "Lojas" }]) }
	];
	var results = document.createElement("div"), inputAtivo = null;
	results.id = "hoursSuggestions";
	results.className = "chain-search-results visual-results-list";
	results.style.cssText = "display:none; position:absolute; z-index:1000; width:" + larguraDropdown + "px; max-width:calc(100vw - 16px); max-height:320px; overflow-y:auto; background:#fff; border:1px solid #ccc; box-sizing:border-box;";
	results.setAttribute("aria-label", "Sugestões de horários");
	document.body.appendChild(results);
	function fechar() {
		results.style.display = "none";
		if (inputAtivo) inputAtivo.setAttribute("aria-expanded", "false");
	}
	sugestoes.forEach(function(sugestao) {
		var botao = document.createElement("button");
		botao.type = "button";
		botao.className = "chain-search-result-item visual-result-item";
		var conteudo = document.createElement("div");
		var nome = document.createElement("span");
		nome.className = "chain-search-result-name visual-item-title";
		nome.textContent = sugestao.nome;
		conteudo.appendChild(nome);
		sugestao.linhas.forEach(function(linha) {
			var detalhe = document.createElement("div");
			detalhe.className = "chain-search-result-id visual-item-subtitle";
			detalhe.textContent = linha;
			conteudo.appendChild(detalhe);
		});
		botao.appendChild(conteudo);
		botao.addEventListener("click", function() {
			var input = inputAtivo, indice = indiceLinhaDoInput(input);
			fechar();
			if (indice < 0 || input.disabled || input.readOnly) return;
			var valor = serializarHoras(sugestao.segmentos);
			var widget = dijit.getEnclosingWidget(input);
			if (widget) widget.set("value", valor, false);
			else input.value = valor;
			verificarAlteracao(input, indice);
			input.focus();
		});
		results.appendChild(botao);
	});
	function atualizar(input) {
		if (inputAtivo && inputAtivo !== input) fechar();
		inputAtivo = input;
		input.setAttribute("aria-controls", results.id);
		if (input.value || input.disabled || input.readOnly) { fechar(); return; }
		var rect = input.getBoundingClientRect();
		var larguraDisponivel = Math.max(0, window.innerWidth - 16);
		var largura = Math.min(larguraDropdown, larguraDisponivel);
		results.style.width = largura + "px";
		results.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - largura - 8)) + window.pageXOffset + "px";
		results.style.top = rect.bottom + window.pageYOffset + "px";
		results.style.display = "block";
		input.setAttribute("aria-expanded", "true");
	}
	document.addEventListener("focusin", function(event) {
		if (event.target.name === "hours" && event.target.type === "text") atualizar(event.target);
		else if (!results.contains(event.target)) fechar();
	});
	document.addEventListener("input", function(event) {
		if (event.target.name === "hours" && event.target.type === "text") atualizar(event.target);
	});
	document.addEventListener("click", function(event) {
		if (event.target !== inputAtivo && !results.contains(event.target)) fechar();
	});
	window.addEventListener("scroll", function() {
		if (inputAtivo && results.style.display !== "none") atualizar(inputAtivo);
	}, true);
	window.addEventListener("resize", function() {
		if (inputAtivo && results.style.display !== "none") atualizar(inputAtivo);
	});
	fsqRegistrarMenuEscape(results, function() { return inputAtivo; }, fechar);
}

dojo.addOnLoad(inicializarSugestoesHoras);

function inicializarAtalhosHoras() {
	document.querySelectorAll(".hours-field-shortcut").forEach(function(atalho) {
		createTooltip(atalho.id, "Editar horas", ["above"]);
		var toque = null;
		function abrir() {
			var input = atalho.parentNode.querySelector("input[name=hours]");
			abrirEditorHoras(indiceLinhaDoInput(input));
		}
		atalho.addEventListener("pointerdown", function(event) {
			if (event.pointerType === "touch") event.preventDefault();
		});
		atalho.addEventListener("touchstart", function(event) {
			if (event.touches.length !== 1 || event.changedTouches.length !== 1) {
				toque = null;
				return;
			}
			var ponto = event.changedTouches[0];
			toque = { id: ponto.identifier, x: ponto.clientX, y: ponto.clientY };
		}, { passive: true });
		atalho.addEventListener("touchmove", function(event) {
			if (!toque) return;
			if (event.touches.length !== 1 || event.changedTouches.length !== 1) {
				toque = null;
				return;
			}
			var ponto = event.changedTouches[0];
			var escala = window.visualViewport ? window.visualViewport.scale : 1;
			var limite = 10 / escala;
			if (ponto.identifier !== toque.id || Math.abs(ponto.clientX - toque.x) > limite ||
				Math.abs(ponto.clientY - toque.y) > limite) toque = null;
		}, { passive: true });
		atalho.addEventListener("touchcancel", function() { toque = null; });
		atalho.addEventListener("touchend", function(event) {
			var inicio = toque;
			toque = null;
			if (!inicio || event.defaultPrevented || event.touches.length || event.changedTouches.length !== 1) return;
			var ponto = event.changedTouches[0];
			var rect = atalho.getBoundingClientRect();
			if (ponto.identifier !== inicio.id || ponto.clientX < rect.left || ponto.clientX > rect.right ||
				ponto.clientY < rect.top || ponto.clientY > rect.bottom) return;
			// iOS pode não gerar click depois que o campo perde o foco.
			event.preventDefault();
			abrir();
		}, { passive: false });
		atalho.addEventListener("click", function(event) {
			event.preventDefault();
			abrir();
		});
		atalho.addEventListener("keydown", function(event) {
			if (event.key === " ") {
				event.preventDefault();
				atalho.click();
			}
		});
	});
}

dojo.addOnLoad(inicializarAtalhosHoras);

function processarCategoriaBusca(id, nome, icone, focarArvore) {
	var result = adicionarCategoriaSelecionada(id, nome, icone);
	mostrarStatusSelecaoCategoria(result, nome);
	if (focarArvore && result !== "limit") selecionarCategoriaNaArvore(id);
}

function mostrarStatusSelecaoCategoria(result, nome) {
	if (result === "duplicate") {
		atualizarStatusBuscaCategoria("Esta categoria já está selecionada.", "error");
	} else if (result === "limit") {
		atualizarStatusBuscaCategoria("O limite de 3 categorias foi atingido.", "error");
	} else if (result === "added") {
		atualizarStatusBuscaCategoria('Categoria "' + nome + '" adicionada.', "success");
	}
}

function atualizarStatusBuscaCategoria(message, status) {
	var statusNode = dojo.byId("categorySearchStatus");
	if (!statusNode) return;
	statusNode.textContent = message || "";
	statusNode.className = "category-search-status" + (status ? " is-" + status : "");
	statusNode.style.display = message ? "block" : "none";
}

function selecionarCategoriaNaArvore(id) {
	var tree = dijit.byId("treeContainer");
	var path = categoryPaths[id];
	if (!tree || !path) return;

	function expandirCaminho(node, pathIndex) {
		var children = node.getChildren();
		var targetNode = null;
		for (var i = 0; i < children.length; i++) {
			if (children[i].getIdentity() === path[pathIndex]) {
				targetNode = children[i];
				break;
			}
		}
		if (!targetNode) return;

		if (pathIndex === path.length - 1) {
			tree.set("selectedNodes", [targetNode]);
			tree.focusNode(targetNode);
			return;
		}

		tree._expandNode(targetNode).then(function() {
			expandirCaminho(targetNode, pathIndex + 1);
		});
	}

	expandirCaminho(tree.rootNode, 0);
}

function adicionarCategoriaSelecionada(id, nome, icone) {
	var idsNode = dojo.byId("catsIds");
	var ids = idsNode && idsNode.innerHTML ? idsNode.innerHTML.split(",") : [];
	if (ids.indexOf(id) !== -1) return "duplicate";
	if (ids.length >= 3) return "limit";

	var nomes = dojo.query("#catsContainer .selected-item").map(function(node) {
		return nomeItemSelecionado(node);
	});
	var iconesNode = dojo.byId("catsIcones");
	var icones = iconesNode && iconesNode.innerHTML ? iconesNode.innerHTML.split(",") : [];
	ids.push(id);
	nomes.push(nome);
	icones.push(icone);
	atualizarCategorias(nomes, ids.join(","), icones.join(","));
	return "added";
}

/**
 * Conta quantas venues têm dados completos (podem ter categorias editadas)
 * @returns {number} Quantidade de venues com dados completos e não desabilitadas
 */
function contarVenuesComDadosCompletos() {
	var count = 0;
	for (var i = 0; i < document.forms.length; i++) {
		if (venuesComDadosCompletos.indexOf(i) !== -1 && dojo.query("input[name=selecao]")[i].disabled != true) {
			count++;
		}
	}
	return count;
}

/**
 * Verifica se há venues com dados parciais (sem todas as categorias)
 * @returns {boolean} True se houver pelo menos uma venue com dados parciais
 */
function temVenuesComDadosParciais() {
	for (var i = 0; i < document.forms.length; i++) {
		if (venuesComDadosCompletos.indexOf(i) === -1 && dojo.query("input[name=selecao]")[i].disabled != true) {
			return true;
		}
	}
	return false;
}

function editarCategorias(i) {
	var nomes = [];
	var ids =	 "";
	var icones = "";
	if (dojo.byId("cid" + i).value != "") {
		nomes = dojo.byId("cna" + i).value.split(",", 3);
		ids = dojo.byId("cid" + i).value;
		icones = dojo.byId("cic" + i).value;
	}
	atualizarCategorias(nomes, ids, icones, ids ? ids.split(",")[0] : "");
	dojo.byId("venueIndex").innerHTML = i;

	// Garante que a árvore de categorias está montada antes de abrir modal
	// Verifica se existe o widget Tree real (não apenas o container DOM)
	var containerElement = dojo.byId("treeContainer");
	var hasTreeWidget = containerElement && containerElement.children && containerElement.children.length > 0;

	if (!hasTreeWidget) {
		debugLog('🌳 Árvore de categorias não existe ou está vazia, verificando cache...');
		var cachedCategories = localStorage.getItem(fsqObterChaveCategorias());
		if (cachedCategories) {
			try {
				var resposta = JSON.parse(cachedCategories);
				debugLog('✅ Reconstruindo árvore a partir do cache');
				montarArvore(resposta);
				debugLog('🌳 Árvore reconstruída com sucesso');
			} catch (e) {
				debugLog('❌ Erro ao reconstruir árvore, carregando da API:', e);
				carregarListaCategorias();
			}
		} else {
			debugLog('📡 Cache vazio, carregando categorias da API');
			carregarListaCategorias();
		}
	} else {
		debugLog('✅ Árvore de categorias já existe, reutilizando');
	}

	dijit.byId("dlg_cats").show();
	inicializarBuscaCategorias();
	var categoriaInput = dijit.byId("categorySearchInput");
	if (categoriaInput) categoriaInput.set("value", "");
	if (categorySearchWidget) categorySearchWidget.limpar();
	atualizarStatusBuscaCategoria("", "");

	// Habilita checkbox apenas se houver 2+ venues com dados completos
	var totalComDadosCompletos = contarVenuesComDadosCompletos();
	if (totalComDadosCompletos >= 2) {
		dijit.byId("editAllCheckbox").attr("checked", false);
		dijit.byId("editAllCheckbox").attr("disabled", false);
	} else {
		dijit.byId("editAllCheckbox").attr("checked", false);
		dijit.byId("editAllCheckbox").attr("disabled", true);
	}
}

function removerCategoria(i) {
	if (timer)
		clearTimeout(timer);
	timer = setTimeout(function remover() {
		var container = dojo.byId("catsContainer");
		var items = container.querySelectorAll(".selected-item");
		var ids = dojo.byId("catsIds").innerHTML.split(",");
		var icones = dojo.byId("catsIcones").innerHTML.split(",");
		var nomes = [];
		var primaryId = obterIdPrimarioSelecionado(container, dojo.byId("catsIds").innerHTML);
		var removedName = "";
		for (var itemIndex = 0; itemIndex < items.length; itemIndex++) {
			nomes.push(nomeItemSelecionado(items[itemIndex]));
			if (itemIndex === parseInt(i, 10) - 1) removedName = nomes[itemIndex];
		}
		var targetIndex = parseInt(i, 10) - 1;
		ids.splice(targetIndex, 1);
		icones.splice(targetIndex, 1);
		nomes.splice(targetIndex, 1);
		if (ids.indexOf(primaryId) === -1) primaryId = ids[0] || "";
		atualizarCategorias(nomes, ids.join(","), icones.join(","), primaryId);
		atualizarStatusBuscaCategoria('Categoria "' + removedName + '" removida.', "success");
	}, 250);
}

function tornarCategoriaPrimaria(i) {
	var container = dojo.byId("catsContainer");
	var items = container.querySelectorAll(".selected-item");
	var targetIndex = parseInt(i, 10) - 1;
	var categoryName = nomeItemSelecionado(items[targetIndex]);
	var alreadyPrimary = items[targetIndex].getAttribute("data-primary") === "true";
	var ids = dojo.byId("catsIds").innerHTML;
	var icones = dojo.byId("catsIcones").innerHTML;
	var nomes = [];
	for (var itemIndex = 0; itemIndex < items.length; itemIndex++) {
		nomes.push(nomeItemSelecionado(items[itemIndex]));
	}
	var primaryId = ids ? ids.split(",")[targetIndex] : "";
	atualizarCategorias(nomes, ids, icones, primaryId);
	var message = alreadyPrimary
		? 'Categoria "' + categoryName + '" já é a primária.'
		: 'Categoria "' + categoryName + '" definida como primária.';
	atualizarStatusBuscaCategoria(message, "success");
}

function salvarCategorias() {
	var venueIndex, venueLoop;
	var nomes = "";

	// Verifica se checkbox está marcada e há venues com dados parciais
	if (dijit.byId("editAllCheckbox").checked && temVenuesComDadosParciais()) {
		// Mostra modal de confirmação
		mostrarConfirmacaoEdicaoMultiplaCategorias();
		return;
	}

	// Processa a edição normalmente
	processarEdicaoCategorias();
}

/**
 * Mostra modal de confirmação quando há venues com dados parciais
 */
function mostrarConfirmacaoEdicaoMultiplaCategorias() {
	var totalComDadosCompletos = contarVenuesComDadosCompletos();
	var totalParciais = 0;
	for (var i = 0; i < document.forms.length; i++) {
		if (venuesComDadosCompletos.indexOf(i) === -1 && dojo.query("input[name=selecao]")[i].disabled != true) {
			totalParciais++;
		}
	}

	// Textos com singular e plural corretos
	var textoParciais = totalParciais === 1
		? "Há <strong>1 local</strong> carregado com dados parciais que não pode ter as categorias alteradas sem risco de perda de informações."
		: "Há <strong>" + totalParciais + " locais</strong> carregados com dados parciais que não podem ter as categorias alteradas sem risco de perda de informações.";

	var textoCompletos = totalComDadosCompletos === 1
		? "Apenas <strong>1 local</strong> carregado com dados completos será alterado."
		: "Apenas <strong>" + totalComDadosCompletos + " locais</strong> carregados com dados completos serão alterados.";

	// Atualiza apenas o conteúdo da mensagem, não o dialog inteiro
	dojo.byId("confirmEditAllCategoriesMessage").innerHTML =
		"<p style='margin: 10px 0;'><strong>Atenção:</strong> " + textoParciais + "</p>" +
		"<p style='margin: 10px 0;'>" + textoCompletos + "</p>" +
		"<p style='margin: 10px 0;'><strong>O que deseja fazer?</strong></p>";

	dijit.byId("dlg_confirmEditAllCategories").show();
}

/**
 * Processa a edição de categorias (aplicável apenas a venues com dados completos se editAllCheckbox estiver marcada)
 */
function processarEdicaoCategorias() {
	var venueIndex, venueLoop;
	var nomes = "";
	if (dojo.byId("catsIds").innerHTML != "") {
		var selecionadas = obterItensSelecionadosPrimariaPrimeiro(
			dojo.byId("catsContainer"),
			dojo.byId("catsIds").innerHTML,
			dojo.byId("catsIcones").innerHTML
		);
		nomes = selecionadas.nomes.join(",");
		dojo.byId("catsIds").innerHTML = selecionadas.ids.join(",");
		dojo.byId("catsIcones").innerHTML = selecionadas.icones.join(",");
		if (dijit.byId("editAllCheckbox").checked) {
			venueIndex = 0;
			venueLoop = document.forms.length - 1;
		} else {
			venueIndex = dojo.byId("venueIndex").innerHTML;
			venueLoop = venueIndex;
		}
		for (i = venueIndex; i <= venueLoop; i++) {
			// Se editAllCheckbox estiver marcada, aplica apenas em venues com dados completos
			var podeEditar = !dijit.byId("editAllCheckbox").checked || venuesComDadosCompletos.indexOf(i) !== -1;

			if (dojo.query("input[name=selecao]")[i].disabled != true && podeEditar) {
				dojo.byId("cna" + i).value = nomes;
				dojo.byId("cid" + i).value = dojo.byId("catsIds").innerHTML;
				dojo.byId("cic" + i).value = dojo.byId("catsIcones").innerHTML;
				dojo.byId("icone" + i).innerHTML = "<a id='catLnk" + i + "' href='javascript:editarCategorias(" + i + ")'><img id=catImg" + i + " src='" + dojo.byId("cic" + i).value.split(",", 1)[0] + "' style='height: 22px; width: 22px; margin-left: 0px'></a>";

				// SOLUÇÃO SIMPLES: Lê categoryId ORIGINAL do CSV (essa coluna NUNCA é modificada)
				// Ela sempre contém o estado original do Foursquare, servindo como fonte da verdade
				var indexCategoryId = csv[0].indexOf("categoryId");
				var categoryIdOriginalCSV = "";
				var categoriasOriginais = [];

				if (indexCategoryId !== -1 && csv[parseInt(i) + 1] && csv[parseInt(i) + 1][indexCategoryId]) {
					categoryIdOriginalCSV = csv[parseInt(i) + 1][indexCategoryId].replace(/"/g, "");
					if (categoryIdOriginalCSV) {
						categoriasOriginais = categoryIdOriginalCSV.split(",");
					}
				}

				// Pega categorias NOVAS selecionadas na árvore
				var categoryIds = dojo.byId("cid" + i).value;
				var categoriasNovas = categoryIds.split(",");

				debugLog('📋 CSV[categoryId] ORIGINAL (imutável) - Linha', i, ':', categoriasOriginais.join(', ') || '(vazio)');
				debugLog('📋 Categorias NOVAS (selecionadas) - Linha', i, ':', categoriasNovas.join(', '));

				// Calcula diferenças comparando SEMPRE com categorias ORIGINAIS do CSV
				// Categorias removidas: estavam no original mas não estão mais nas novas
				categoriasRemover = categoriasOriginais.filter(function(val) {
					return categoriasNovas.indexOf(val) == -1;
				});

				// Categorias adicionadas (secundárias): estão nas novas mas não no original
				// IMPORTANTE: Só adiciona secundárias (índices 1 e 2) porque primaryCategoryId já cuida da primária
				var categoriasSecundariasNovas = [];
				for (var j = 1; j < categoriasNovas.length && j <= 2; j++) {
					if (categoriasOriginais.indexOf(categoriasNovas[j]) == -1) {
						categoriasSecundariasNovas.push(categoriasNovas[j]);
					}
				}

				debugLog('🔍 Diferenças calculadas - Adicionar:', categoriasSecundariasNovas.join(',') || '(nenhuma)', '| Remover:', categoriasRemover.join(',') || '(nenhuma)');

				// Atualiza removeCategoryIds no CSV (SEMPRE, mesmo se vazio para limpar valores antigos)
				var indexRemove = csv[0].indexOf("removeCategoryIds");
				if (categoriasRemover.length > 0) {
					csv[parseInt(i) + 1][indexRemove] = '"' + categoriasRemover.toString() + '"';
					debugLog('🗑️ CSV[removeCategoryIds] atualizado - Linha', i, ':', categoriasRemover.toString());
				} else {
					csv[parseInt(i) + 1][indexRemove] = '""'; // Limpa coluna se não há categorias a remover
					debugLog('ℹ️ Nenhuma categoria removida na linha', i, '- CSV[removeCategoryIds] limpo');
				}

				// Atualiza primaryCategoryId se mudou em relação ao original
				if (categoriasOriginais.length > 0 && categoriasOriginais[0] != categoriasNovas[0]) {
					var index = csv[0].indexOf("primaryCategoryId");
					csv[parseInt(i) + 1][index] = '"' + categoriasNovas[0] + '"';
					debugLog('⭐ CSV[primaryCategoryId] atualizado - Linha', i, ': de', categoriasOriginais[0], 'para', categoriasNovas[0]);
				} else if (categoriasOriginais.length === 0) {
					// Venue com dados parciais sendo editada pela primeira vez
					var index = csv[0].indexOf("primaryCategoryId");
					csv[parseInt(i) + 1][index] = '"' + categoriasNovas[0] + '"';
					debugLog('⭐ CSV[primaryCategoryId] definido pela primeira vez - Linha', i, ':', categoriasNovas[0]);
				} else {
					debugLog('ℹ️ Categoria primária não mudou na linha', i, '(permanece:', categoriasOriginais[0] || 'vazio', ')');
				}

				// Atualiza addCategoryIds no CSV (SEMPRE, mesmo se vazio para limpar valores antigos)
				var indexAdd = csv[0].indexOf("addCategoryIds");
				if (categoriasSecundariasNovas.length > 0) {
					csv[parseInt(i) + 1][indexAdd] = '"' + categoriasSecundariasNovas.toString() + '"';
					debugLog('➕ CSV[addCategoryIds] atualizado - Linha', i, ':', categoriasSecundariasNovas.toString());
				} else {
					csv[parseInt(i) + 1][indexAdd] = '""'; // Limpa coluna se não há categorias a adicionar
					debugLog('ℹ️ Nenhuma categoria secundária nova na linha', i, '- CSV[addCategoryIds] limpo');
				}

				// AGORA SIM: Atualiza array global categorias[] após calcular diferenças
				if (categorias[i]) {
					categorias[i].ids = categoryIds;
					categorias[i].nomes = nomes;
					categorias[i].icones = dojo.byId("cic" + i).value;
					debugLog('📝 Array categorias[] atualizado - Índice', i);
				}
				dojo.byId("result" + i).innerHTML = "";
				marcarLinhaEditada(i);
				//console.log(dojo.byId("cna" + i).value);
				//console.log(dojo.byId("cid" + i).value);
				//console.log(dojo.byId("cic" + i).value);
				//console.log(csv[parseInt(i) + 1][2], csv[parseInt(i) + 1][index]);
				createTooltip("catLnk" + i, "<span style=\"font-size: 12px\">" + nomes.replace(/,/gi, ", ") + "</span>");
			}
		}
		dijit.byId('dlg_cats').hide();
		//dijit.byId("menuItemExportarCSV").setAttribute("disabled", true);
	}
}

function atualizarRedes(items, primaryId) {
	var container = dojo.byId("chainsContainer");
	if (!container) return;
	items = (items || []).map(function(item) {
		return { id: String(item.id || ""), name: String(item.name || ""), logo: String(item.logo || "") };
	});
	if (primaryId === undefined) primaryId = obterIdPrimarioSelecionado(container, "");
	if (!items.some(function(item) { return item.id === primaryId; })) primaryId = items.length ? items[0].id : "";
	container.innerHTML = "";
	if (items.length > 0) {
		for (var j = 0; j < items.length; j++) {
			criarItemSelecionado(container, "rede" + (j + 1), j + 1, items[j].name, items[j].logo, "rede", items[j].id, items[j].id === primaryId);
		}
	} else {
		container.innerHTML = "<span class='chain-selection-empty'>Nenhuma rede selecionada</span>";
	}
	if (dojo.byId("chainsIds")) dojo.byId("chainsIds").textContent = JSON.stringify(items);
	if (dojo.byId("chainsLogos")) dojo.byId("chainsLogos").textContent = "";
}

function configurarEdicaoMultiplaRedes(marcado) {
	var habilitada = contarVenuesComDadosCompletos() >= 2;
	dijit.byId("editAllChainsCheckbox").attr("checked", habilitada && marcado);
	dijit.byId("editAllChainsCheckbox").attr("disabled", !habilitada);
}

function configurarBuscaReativaRede() {
	if (timerBuscaRede) clearTimeout(timerBuscaRede);
	sequenciaBuscaRede++;
	if (xhrBuscaRede) {
		xhrBuscaRede.abort();
		xhrBuscaRede = null;
	}
	var inputWidget = dijit.byId("inputChainSearch");
	if (!inputWidget || !inputWidget.textbox || inputWidget.textbox.chainSearchListenersAdded) return;
	var input = inputWidget.textbox;
	input.chainSearchListenersAdded = true;
	fsqRegistrarMenuEscape(dojo.byId("chainsResultsContainer"), function() { return input; }, function() {
		if (timerBuscaRede) clearTimeout(timerBuscaRede);
		sequenciaBuscaRede++;
		if (xhrBuscaRede) { xhrBuscaRede.abort(); xhrBuscaRede = null; }
		dojo.byId("chainsResultsContainer").style.display = "none";
	});
	input.addEventListener("input", function() {
		debounceBuscarRedePeloNome(inputWidget.get("value"));
	});
	input.addEventListener("keydown", function(event) {
		if (event.key === "Enter" || event.keyCode === 13) {
			event.preventDefault();
			buscarRedePeloNome(inputWidget.get("value"));
		}
	});
}

function editarRedes(i) {
	var items = obterItensRede(redes[i]);
	atualizarRedes(items, items.length ? items[0].id : "");
	dojo.byId("venueChainIndex").innerHTML = i;

	var resContainer = dojo.byId("chainsResultsContainer");
	if (resContainer) {
		resContainer.innerHTML = "";
		resContainer.style.display = "none";
	}
	atualizarStatusBuscaRede("", "");

	dijit.byId("dlg_chains").show();
	configurarBuscaReativaRede();
	if (dijit.byId("inputChainSearch")) dijit.byId("inputChainSearch").set("value", "");

	configurarEdicaoMultiplaRedes(false);
}

function removerRede(index) {
	if (timerRede)
		clearTimeout(timerRede);
	timerRede = setTimeout(function remover() {
		var chainElements = dojo.query("#chainsContainer .categoria");
		var selecionadas = obterItensSelecionadosPrimariaPrimeiro(dojo.byId("chainsContainer"));
		var currentItems = selecionadas.items;
		var primaryId = obterIdPrimarioSelecionado(dojo.byId("chainsContainer"), "");
		var targetIdx = parseInt(index) - 1;
		var removedName = currentItems[targetIdx] && currentItems[targetIdx].name;
		if (targetIdx >= 0 && targetIdx < currentItems.length) {
			currentItems.splice(targetIdx, 1);
		}
		if (!currentItems.some(function(item) { return item.id === primaryId; })) primaryId = currentItems.length ? currentItems[0].id : "";
		atualizarRedes(currentItems, primaryId);
		if (removedName) {
			atualizarStatusBuscaRede('Rede "' + removedName + '" removida.', "success");
		}
	}, 250);
}

function tornarRedePrimaria(index) {
	if (timerRede)
		clearTimeout(timerRede);
	var selecionadas = obterItensSelecionadosPrimariaPrimeiro(dojo.byId("chainsContainer"));
	var currentItems = selecionadas.items;
	var targetIdx = parseInt(index) - 1;
	if (targetIdx >= 0 && targetIdx < currentItems.length) {
		var primaryName = currentItems[targetIdx].name;
		var primaryId = currentItems[targetIdx].id;
		var alreadyPrimary = obterIdPrimarioSelecionado(dojo.byId("chainsContainer"), "") === primaryId;
		atualizarRedes(currentItems, primaryId);
		var message = alreadyPrimary
			? 'Rede "' + primaryName + '" já é a primária.'
			: 'Rede "' + primaryName + '" definida como primária.';
		atualizarStatusBuscaRede(message, "success");
	}
}

function atualizarStatusBuscaRede(message, status) {
	var statusNode = dojo.byId("chainSearchStatus");
	if (!statusNode) return;
	statusNode.textContent = message || "";
	statusNode.className = "chain-search-status" + (status ? " is-" + status : "");
}

function salvarRedes() {
	if (dijit.byId("editAllChainsCheckbox") && dijit.byId("editAllChainsCheckbox").checked && temVenuesComDadosParciais()) {
		mostrarConfirmacaoEdicaoMultiplaRedes();
		return;
	}
	processarEdicaoRedes();
}

function mostrarConfirmacaoEdicaoMultiplaRedes() {
	var totalComDadosCompletos = contarVenuesComDadosCompletos();
	var totalParciais = 0;
	for (var i = 0; i < document.forms.length; i++) {
		if (venuesComDadosCompletos.indexOf(i) === -1 && dojo.query("input[name=selecao]")[i].disabled != true) {
			totalParciais++;
		}
	}

	var textoParciais = totalParciais === 1
		? "Há <strong>1 local</strong> carregado com dados parciais que não pode ter as redes alteradas sem risco de perda de informações."
		: "Há <strong>" + totalParciais + " locais</strong> carregados com dados parciais que não podem ter as redes alteradas sem risco de perda de informações.";
	var textoCompletos = totalComDadosCompletos === 1
		? "Apenas <strong>1 local</strong> carregado com dados completos será alterado."
		: "Apenas <strong>" + totalComDadosCompletos + " locais</strong> carregados com dados completos serão alterados.";

	dojo.byId("confirmEditAllChainsMessage").innerHTML =
		"<p style='margin: 10px 0;'><strong>Atenção:</strong> " + textoParciais + "</p>" +
		"<p style='margin: 10px 0;'>" + textoCompletos + "</p>" +
		"<p style='margin: 10px 0;'><strong>O que deseja fazer?</strong></p>";

	dijit.byId("dlg_confirmEditAllChains").show();
}

function processarEdicaoRedes() {
	var venueIndex, venueLoop;
	var selecionadas = obterItensSelecionadosPrimariaPrimeiro(
		dojo.byId("chainsContainer"),
		"",
		""
	);
	var ids = selecionadas.ids.join(",");
	var items = selecionadas.items;

	if (dijit.byId("editAllChainsCheckbox") && dijit.byId("editAllChainsCheckbox").checked) {
		venueIndex = 0;
		venueLoop = document.forms.length - 1;
	} else {
		venueIndex = parseInt(dojo.byId("venueChainIndex").innerHTML);
		venueLoop = venueIndex;
	}

	for (var i = venueIndex; i <= venueLoop; i++) {
		var aplicarEmVenueCompleta = !dijit.byId("editAllChainsCheckbox").checked || venuesComDadosCompletos.indexOf(i) !== -1;
		if (document.forms[i] && dojo.query("input[name=selecao]")[i] && dojo.query("input[name=selecao]")[i].disabled != true && aplicarEmVenueCompleta) {
			redes[i] = new Rede(items);
			atualizarCamposRedes(i);

			var chainIconeElem = dojo.byId("chainIcone" + i);
			if (chainIconeElem) renderizarIconeRede(chainIconeElem, i, items[0] || null, true, items.length ? 1 : 0.4);

			// Compara com rede original do CSV
			var indexChainId = csv[0].indexOf("venueChainId");
			var chainIdOriginalCSV = "";
			var redesOriginais = [];

			if (indexChainId !== -1 && csv[parseInt(i) + 1] && csv[parseInt(i) + 1][indexChainId]) {
				chainIdOriginalCSV = csv[parseInt(i) + 1][indexChainId].replace(/"/g, "");
				if (chainIdOriginalCSV) {
					redesOriginais = chainIdOriginalCSV.split(",");
				}
			}

			var redesNovas = ids ? ids.split(",") : [];

			var redesRemover = redesOriginais.filter(function(val) {
				return redesNovas.indexOf(val) == -1;
			});

			var redesAdicionar = [];
			for (var j = 1; j < redesNovas.length; j++) {
				if (redesOriginais.indexOf(redesNovas[j]) == -1) {
					redesAdicionar.push(redesNovas[j]);
				}
			}

			var indexRemoveChain = csv[0].indexOf("removeVenueChainIds");
			if (indexRemoveChain !== -1) {
				if (redesRemover.length > 0) {
					csv[parseInt(i) + 1][indexRemoveChain] = '"' + redesRemover.toString() + '"';
				} else {
					csv[parseInt(i) + 1][indexRemoveChain] = '""';
				}
			}

			var indexAddChain = csv[0].indexOf("addVenueChainIds");
			if (indexAddChain !== -1) {
				if (redesAdicionar.length > 0) {
					csv[parseInt(i) + 1][indexAddChain] = '"' + redesAdicionar.toString() + '"';
				} else {
					csv[parseInt(i) + 1][indexAddChain] = '""';
				}
			}

			var indexPrimaryChain = csv[0].indexOf("primaryVenueChainId");
			if (indexPrimaryChain !== -1) {
				if (redesNovas.length > 0 && (redesOriginais.length === 0 || redesOriginais[0] !== redesNovas[0])) {
					csv[parseInt(i) + 1][indexPrimaryChain] = '"' + redesNovas[0] + '"';
				} else {
					csv[parseInt(i) + 1][indexPrimaryChain] = '""';
				}
			}

			dojo.byId("result" + i).innerHTML = "";
			marcarLinhaEditada(i);
		}
	}
	dijit.byId("dlg_chains").hide();
}

function debounceBuscarRedePeloNome(query) {
	if (timerBuscaRede) clearTimeout(timerBuscaRede);
	sequenciaBuscaRede++;
	var sequencia = sequenciaBuscaRede;
	if (xhrBuscaRede) {
		xhrBuscaRede.abort();
		xhrBuscaRede = null;
	}
	query = (query || "").trim();
	var resultsContainer = dojo.byId("chainsResultsContainer");
	if (query.length < 2) {
		resultsContainer.innerHTML = "";
		resultsContainer.style.display = "none";
		atualizarStatusBuscaRede("", "");
		return;
	}
	timerBuscaRede = setTimeout(function() {
		buscarRedePeloNome(query, sequencia);
	}, 300);
}

function buscarRedePeloNome(query, sequencia) {
	var inputWidget = dijit.byId("inputChainSearch");
	if (typeof query !== "string") query = inputWidget ? inputWidget.get("value") : "";
	query = query.trim();
	if (sequencia === undefined) {
		if (timerBuscaRede) clearTimeout(timerBuscaRede);
		sequencia = ++sequenciaBuscaRede;
		if (xhrBuscaRede) xhrBuscaRede.abort();
	}
	if (sequencia !== sequenciaBuscaRede) return;
	var resultsContainer = dojo.byId("chainsResultsContainer");
	var token = getOauthToken();
	if (!token) return handleMissingOauthToken("pesquisar redes");
	if (!query) return;

	if (query.length === 24 && /^[0-9a-f]{24}$/i.test(query)) {
		mostrarMensagemBuscaRede("Buscando detalhes da rede por ID...", "muted");
		var xhrId = new XMLHttpRequest();
		xhrBuscaRede = xhrId;
		xhrId.open("GET", "https://api.foursquare.com/v2/chains/" + query + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO, true);
		xhrId.onreadystatechange = function() {
			if (xhrId.readyState !== 4 || sequencia !== sequenciaBuscaRede) return;
			xhrBuscaRede = null;
			if (xhrId.status === 200) {
				try {
					var resp = JSON.parse(xhrId.responseText);
					if (resp.response && resp.response.venueChain) {
						var vc = resp.response.venueChain;
						var logo = formatarLogoRede(vc.logo);
						var nome = (vc.bestName && vc.bestName.name) ? vc.bestName.name : vc.id;
						adicionarRedeNaEdicao(vc.id, nome, logo);
						setTimeout(function() {
							if (sequencia === sequenciaBuscaRede) resultsContainer.style.display = "none";
						}, 1500);
						return;
					}
				} catch(e) {}
			}
			adicionarRedeNaEdicao(query, "Rede (" + query.substr(0, 8) + "...) ", "https://app.foursquare.com/img/categories_v2/none_bg_32.png");
			setTimeout(function() {
				if (sequencia === sequenciaBuscaRede) resultsContainer.style.display = "none";
			}, 1500);
		};
		xhrId.send();
		return;
	}

	mostrarMensagemBuscaRede("Buscando redes...", "muted");
	var xhr = new XMLHttpRequest();
	xhrBuscaRede = xhr;
	var endpoint;
	if (obterNivelPlacemaker() >= 9) {
		endpoint = "https://api.foursquare.com/v2/chains/search?query=" + encodeURIComponent(query) +
			"&oauth_token=" + encodeURIComponent(token) + "&v=" + DATA_VERSIONAMENTO;
	} else {
		endpoint = "https://api.foursquare.com/v2/search/autocomplete?locale=pt&explicit-lang=false&v=" + CHAIN_AUTOCOMPLETE_VERSION +
			"&query=" + encodeURIComponent(query) + "&group=venuechains&wsid=" + obterWsidBuscaRede() + "&oauth_token=" + encodeURIComponent(token);
	}
	xhr.open("GET", endpoint, true);
	xhr.onreadystatechange = function() {
		if (xhr.readyState !== 4 || sequencia !== sequenciaBuscaRede) return;
		xhrBuscaRede = null;
		if (xhr.status === 200) {
			try {
				var resp = JSON.parse(xhr.responseText);
				var response = resp.response || {};
				var results = Array.isArray(response.results) ? response.results : [];
				if (!results.length && Array.isArray(response.groups)) {
					var chainGroup = response.groups.filter(function(group) { return group.type === "venueChains"; })[0];
					results = chainGroup && Array.isArray(chainGroup.items) ? chainGroup.items : [];
				}
				if (results.length > 0) {
					resultsContainer.innerHTML = "";
					results.forEach(function(r) {
						var logo = formatarLogoRede(r.logo);
						var nome = (r.bestName && r.bestName.name) ? r.bestName.name : r.id;
						var item = document.createElement("button");
						item.type = "button";
						item.className = "chain-search-result-item visual-result-item";
						var main = document.createElement("div");
						main.className = "chain-search-result-main visual-item-left";
						var image = document.createElement("img");
						image.src = logo;
						image.alt = "";
						image.onerror = function() { this.src = "https://app.foursquare.com/img/categories_v2/none_bg_32.png"; };
						var details = document.createElement("div");
						var name = document.createElement("span");
						name.className = "chain-search-result-name visual-item-title";
						name.textContent = nome;
						var identity = document.createElement("div");
						identity.className = "chain-search-result-id visual-item-subtitle";
						identity.textContent = "ID: " + r.id;
						main.appendChild(image);
						details.appendChild(name);
						details.appendChild(identity);
						main.appendChild(details);
						item.appendChild(main);
						if (typeof r.count === "number" || typeof r.countries === "number") {
							var resultCount = document.createElement("div");
							resultCount.className = "chain-search-result-count visual-item-right";
							if (typeof r.count === "number") {
								var countLabel = document.createElement("div");
								countLabel.textContent = r.count + (r.count === 1 ? " local" : " locais");
								resultCount.appendChild(countLabel);
							}
							if (typeof r.countries === "number") {
								var countriesLabel = document.createElement("div");
								countriesLabel.textContent = r.countries + (r.countries === 1 ? " país" : " países");
								resultCount.appendChild(countriesLabel);
							}
							item.appendChild(resultCount);
						}
						resultsContainer.appendChild(item);
						dojo.connect(item, "onclick", function() {
							adicionarRedeNaEdicao(r.id, nome, logo);
						});
					});
					resultsContainer.style.display = "block";
				} else {
					mostrarMensagemBuscaRede("Nenhuma rede encontrada para \"" + query + "\".", "muted");
				}
			} catch(e) {
				mostrarMensagemBuscaRede("Erro ao processar resposta.", "error");
			}
		} else {
			mostrarMensagemBuscaRede("Erro na consulta da API (" + xhr.status + ").", "error");
		}
	};
	xhr.send();
}

function mostrarMensagemBuscaRede(message, status) {
	var resultsContainer = dojo.byId("chainsResultsContainer");
	resultsContainer.innerHTML = "";
	var messageNode = document.createElement("div");
	messageNode.className = "chain-search-message is-" + status;
	messageNode.textContent = message;
	resultsContainer.appendChild(messageNode);
	resultsContainer.style.display = "block";
}

function adicionarRedeNaEdicao(id, nome, logo) {
	var currentItems = obterItensSelecionadosPrimariaPrimeiro(dojo.byId("chainsContainer")).items;

	if (currentItems.some(function(item) { return item.id === id; })) {
		atualizarStatusBuscaRede("Esta rede já está selecionada.", "error");
		return "duplicate";
	}
	if (currentItems.length >= 3) {
		atualizarStatusBuscaRede("O limite de 3 redes foi atingido.", "error");
		return "limit";
	}
	currentItems.push({ id: id, name: nome, logo: logo || "https://app.foursquare.com/img/categories_v2/none_bg_32.png" });
	atualizarRedes(currentItems);
	atualizarStatusBuscaRede('Rede "' + nome + '" adicionada.', "success");

	var resContainer = dojo.byId("chainsResultsContainer");
	if (resContainer) resContainer.style.display = "none";
	return "added";
}

function escapeTooltipHtml(value) {
	var replacements = {
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		'"': "&quot;",
		"'": "&#39;"
	};
	return String(value).replace(/[&<>"']/g, function(character) {
		return replacements[character];
	});
}

function createTooltip(target_id, content, position) {
	destroyTooltip(target_id);
	var options = {
		connectId: [target_id],
		label: content
	};
	if (position) options.position = position;
	var tooltip = new dijit.Tooltip(options);
	tooltip.domNode.id = 'tt_' + target_id;
	document.body.appendChild(tooltip.domNode);
}

var indiceAncoraSelecao = null;

function inicializarSelecaoEmIntervalo() {
	var checkboxes = dojo.query("input[name=selecao]");
	var dicasAtivas = checkboxes.length >= 3;

	checkboxes.forEach(function(checkbox) {
		var checkboxWidget = dijit.byId(checkbox.id);
		if (!checkboxWidget) return;

		var indiceCheckbox = parseInt(checkbox.value, 10);
		dojo.connect(checkboxWidget.domNode, "onclick", function(event) {
			if (checkboxWidget.get("disabled")) return;
			if (!event.shiftKey || indiceAncoraSelecao === null) {
				indiceAncoraSelecao = indiceCheckbox;
				return;
			}

			var ancora = indiceAncoraSelecao;
			window.setTimeout(function() {
				var widgetClicado = dijit.byId(checkbox.id);
				if (!widgetClicado || widgetClicado.get("disabled")) return;

				var estadoDesejado = widgetClicado.get("checked");
				var inicio = Math.min(ancora, indiceCheckbox);
				var fim = Math.max(ancora, indiceCheckbox);
				var elegiveis = 0;

				checkboxes.forEach(function(checkboxIntervalo) {
					var indiceIntervalo = parseInt(checkboxIntervalo.value, 10);
					if (indiceIntervalo < inicio || indiceIntervalo > fim) return;

					var widgetIntervalo = dijit.byId(checkboxIntervalo.id);
					if (widgetIntervalo && !widgetIntervalo.get("disabled")) {
						elegiveis++;
						widgetIntervalo.set("checked", estadoDesejado);
					}
				});

				if (dicasAtivas && inicio !== fim && elegiveis > 1) {
					checkboxes.forEach(function(item) {
						var widget = dijit.byId(item.id);
						if (widget) destroyTooltip(widget.domNode.id || item.id);
					});
					dicasAtivas = false;
				}
				atualizarItensMenuMais();
			}, 0);
		});

		if (dicasAtivas) {
			var tooltipTargetId = checkboxWidget.domNode.id || checkbox.id;
			createTooltip(
				tooltipTargetId,
				"<span style=\"font-size: 12px\">Utilize a tecla <b>Shift</b> para selecionar<br>um intervalo de locais.</span>"
			);
		}
	});
}

function destroyTooltip(target_id) {
	var obj = dojo.byId('tt_' + target_id);
	if (!obj) return;
	var tooltip = dijit.registry.byNode(obj);
	if (tooltip) {
		tooltip.destroyRecursive();
	} else if (obj.parentNode) {
		obj.parentNode.removeChild(obj);
	}
}

function formattedTime(unix_timestamp) {
	var date = new Date(unix_timestamp * 1000);
	var dia = addZero(date.getDate());
	return dia + "/" + MESES[date.getMonth()] + "/" + date.getFullYear();
}

function atualizarDicaVenue(i) {
	var dica = "<span style=\"font-size: 12px\"><b>" + document.forms[i]["name"].value + "</b>";
	if (document.forms[i]["verified"].value == "true")
		dica += "<img src=\"img/verified.png\" width=\"10\" height=\"10\" style=\"margin-left: 7px\">";
	if ((document.forms[i]["isClosed"].value == "true") || (document.forms[i]["isPrivate"].value == "true") || (document.forms[i]["isDeleted"].value == "true")) {
		dica += "<br><span style=\"color: #df7a77;\"><b>";
		var flags = "";
		if (document.forms[i]["isClosed"].value == "true")
			flags += "(Fechado) ";
		if (document.forms[i]["isPrivate"].value == "true")
			flags += "(Privado) ";
		if (document.forms[i]["isDeleted"].value == "true")
			flags += "(Exclu&iacute;do) ";
		dica += flags.trim() + "</b></span>";
	}
	try {
		if (document.forms[i]["address"].value != "") {
			dica += "<br>" + document.forms[i]["address"].value;
			if (document.forms[i]["crossStreet"].value != "")
				dica += " (" + document.forms[i]["crossStreet"].value + ")";
		} else if (document.forms[i]["crossStreet"].value != "") {
			dica += "<br>" + document.forms[i]["crossStreet"].value;
		}
	} catch(e) {
	}
	try {
		if (document.forms[i]["city"].value != "") {
			dica += "<br>" + document.forms[i]["city"].value;
			if (document.forms[i]["state"].value != "") {
				dica += ", " + document.forms[i]["state"].value;
				if (document.forms[i]["zip"].value != "")
					dica += " " + document.forms[i]["zip"].value;
			}
		} else if (document.forms[i]["state"].value != "") {
			dica += "<br>" + document.forms[i]["state"].value;
			if (document.forms[i]["zip"].value != "")
				dica += " " + document.forms[i]["zip"].value;
		} else if (document.forms[i]["zip"].value != "") {
			dica += "<br>" + document.forms[i]["zip"].value;
		}
	} catch(err) { }
	dica += "<br><span style=\"color: #999999;\"><img src=\"img/maps.png\" width=\"8\" height=\"10\" style=\"opacity: 0.4\"> " + document.forms[i]["checkinsCount"].value + "<img src=\"img/person.png\" width=\"10\" height=\"10\" style=\"opacity: 0.4; margin-left: 7px\"> " + document.forms[i]["usersCount"].value + "<img src=\"img/comment.png\" width=\"10\" height=\"10\" style=\"opacity: 0.4; margin-left: 7px; margin-right: 1px\"> " + document.forms[i]["tipCount"].value;
	if (modo == DADOS_COMPLETOS) {
		dica += "<img src=\"img/photo.png\" width=\"10\" height=\"10\" style=\"opacity: 0.4; margin-left: 7px\"> ";
		(document.forms[i]["photosCount"].value != "") ? dica += document.forms[i]["photosCount"].value : dica += "0";
		dica += "<img src=\"img/heart.png\" width=\"10\" height=\"10\" style=\"opacity: 0.4; margin-left: 7px\"> ";
		(document.forms[i]["likesCount"].value != "") ? dica += document.forms[i]["likesCount"].value : dica += "0";
		dica += "<img src=\"img/list.png\" width=\"10\" height=\"10\" style=\"opacity: 0.4; margin-left: 7px\"> ";
		(document.forms[i]["listedCount"].value != "") ? dica += document.forms[i]["listedCount"].value : dica += "0";
		if (document.forms[i]["createdAt"].value != "")
			dica += "<br>Criada em " + document.forms[i]["createdAt"].value;
	}
	dica += "</span></span>";
	return dica;
}

function montarPrefixoLinhaCsv(venueId, categoryId, chainId, header, incluirCategoria) {
	var campos = ['"' + venueId + '"'];
	if (incluirCategoria) campos.push('"' + (categoryId || "") + '"');
	if (header.indexOf("venueChainId") !== -1) campos.push('"' + (chainId || "") + '"');
	return campos.join("&&");
}

function deveIncluirColunasRedesCsv() {
	return isRedesSelecionada();
}

function removerColunasRedesDoCsv() {
	if (!csv.length || !csv[0]) return;
	var nomesColunasRedes = ["venueChainId", "primaryVenueChainId", "addVenueChainIds", "removeVenueChainIds"];
	for (var coluna = 0; coluna < nomesColunasRedes.length; coluna++) {
		var indice = csv[0].indexOf(nomesColunasRedes[coluna]);
		while (indice !== -1) {
			csv[0].splice(indice, 1);
			for (var linha = 1; linha < csv.length; linha++) {
				if (csv[linha] && csv[linha].length > indice) csv[linha].splice(indice, 1);
			}
			indice = csv[0].indexOf(nomesColunasRedes[coluna]);
		}
	}
}

function montarSufixoLinhaCsv(i, completa, incluirRedes) {
	if (!completa) {
		return [
			document.forms[i]["checkinsCount"].value,
			document.forms[i]["usersCount"].value,
			document.forms[i]["tipCount"].value
		];
	}

	var colunas = ["", "", ""];
	if (incluirRedes) colunas = colunas.concat("", "", "");
	return colunas.concat(
		document.forms[i]["createdAt"].value,
		document.forms[i]["checkinsCount"].value,
		document.forms[i]["usersCount"].value,
		document.forms[i]["tipCount"].value,
		document.forms[i]["likesCount"].value,
		document.forms[i]["listedCount"].value,
		document.forms[i]["photosCount"].value,
		document.forms[i]["isClosed"].value,
		document.forms[i]["isPrivate"].value,
		document.forms[i]["isDeleted"].value
	);
}

function anexarSufixoCsv(i, completa) {
	csv[i + 1] = csv[i + 1].concat(
		montarSufixoLinhaCsv(i, completa, deveIncluirColunasRedesCsv())
	);
}

function atualizarTabela(venue, i) {
	totalCarregadas++;
	var linha = "";
	categorias[i] = new Categoria();
	var sufixo;
	for (j = 0; j < venue.categories.length; j++) {
		categorias[i].ids += venue.categories[j].id + ",";
		categorias[i].nomes += venue.categories[j].name + ",";
		categorias[i].icones += venue.categories[j].icon.prefix + "bg_32" + venue.categories[j].icon.suffix + ",";
	}
	if (categorias[i].ids != undefined) {
		categorias[i].ids = categorias[i].ids.slice(0, -1).replace(/undefined/gi, "");
		dojo.byId("cid" + i).value = categorias[i].ids;
		categorias[i].nomes = categorias[i].nomes.slice(0, -1).replace(/undefined/gi, "");
		dojo.byId("cna" + i).value = categorias[i].nomes;
		categorias[i].icones = categorias[i].icones.slice(0, -1).replace(/undefined/gi, "");
		dojo.byId("cic" + i).value = categorias[i].icones;
		//console.log(dojo.byId("cna" + i).value + " (" + dojo.byId("cid" + i).value + ") [" + dojo.byId("cic" + i).value + "]");
		//console.log(categorias[i].nomes + " (" + categorias[i].ids + ") [" + categorias[i].icones + "]");
	}

	processarRedesVenue(venue, i);
	if (window.appBootstrap && window.appBootstrap.editHours) {
		horarios[i] = null;
		requisicoesHorarios[i] = null;
	}

	document.forms[i]["name"].value = venue.name;
	// Update Dijit widget to hide placeholder
	if (venue.name !== undefined) {
		var nameWidget = dijit.byId(dojo.query("input[name=name]")[i].id);
		if (nameWidget) nameWidget.set("value", venue.name || "");
	}
	document.forms[i]["venuell"].value = (venue.location.lat + ', ' + venue.location.lng).replace(/undefined/gi, "0.0");
	// Update venuell widget
	var venuellValue = (venue.location.lat + ', ' + venue.location.lng).replace(/undefined/gi, "0.0");
	var venuellWidget = dijit.byId(dojo.query("input[name=venuell]")[i].id);
	if (venuellWidget) venuellWidget.set("value", venuellValue);

	// Verifica se esta linha foi marcada para recarregamento (precisa estar aqui para usar depois)
	const isReloading = document.forms[i].getAttribute('data-reloading') === 'true';
	const permitirEdicao = (modo == DADOS_COMPLETOS) || isReloading;

	var chainIdOriginal = (redes[i] && redes[i].ids) ? redes[i].ids : "";
	linha = montarPrefixoLinhaCsv(venue.id, categorias[i].ids, chainIdOriginal, csv[0], permitirEdicao);
	var elementName;
	var length = document.forms[i].elements.length;
	for (j = columnsStartIndex; j < length; j++) {
		if (document.forms[i].elements[j].type == "text") {
			elementName = document.forms[i].elements[j].name;
			switch (elementName) {
			case "name":
				//document.forms[i]["name"].value = venue.name;
				linha += '&&"' + venue.name + '"';
				break;
			case "address":
				document.forms[i]["address"].value = venue.location.address;
				if (venue.location.address !== undefined) {
					var addressWidget = dijit.byId(dojo.query("input[name=address]")[i].id);
					if (addressWidget) addressWidget.set("value", venue.location.address || "");
				}
				linha += '&&"' + venue.location.address + '"';
				break;
			case "crossStreet":
				document.forms[i]["crossStreet"].value = venue.location.crossStreet;
				if (venue.location.crossStreet !== undefined) {
					var crossStreetWidget = dijit.byId(dojo.query("input[name=crossStreet]")[i].id);
					if (crossStreetWidget) crossStreetWidget.set("value", venue.location.crossStreet || "");
				}
				linha += '&&"' + venue.location.crossStreet + '"';
				break;
			case "neighborhood":
				document.forms[i]["neighborhood"].value = venue.location.neighborhood;
				if (venue.location.neighborhood !== undefined) {
					var neighborhoodWidget = dijit.byId(dojo.query("input[name=neighborhood]")[i].id);
					if (neighborhoodWidget) neighborhoodWidget.set("value", venue.location.neighborhood || "");
				}
				linha += '&&"' + venue.location.neighborhood + '"';
				break;
			case "city":
				document.forms[i]["city"].value = venue.location.city;
				if (venue.location.city !== undefined) {
					var cityWidget = dijit.byId(dojo.query("input[name=city]")[i].id);
					if (cityWidget) cityWidget.set("value", venue.location.city || "");
				}
				linha += '&&"' + venue.location.city + '"';
				break;
			case "state":
				document.forms[i]["state"].value = venue.location.state;
				if (venue.location.state !== undefined) {
					var stateWidget = dijit.byId(dojo.query("input[name=state]")[i].id);
					if (stateWidget) stateWidget.set("value", venue.location.state || "");
				}
				linha += '&&"' + venue.location.state + '"';
				break;
			case "zip":
				document.forms[i]["zip"].value = venue.location.postalCode;
				if (venue.location.postalCode !== undefined) {
					var zipWidget = dijit.byId(dojo.query("input[name=zip]")[i].id);
					if (zipWidget) zipWidget.set("value", venue.location.postalCode || "");
				}
				linha += '&&"' + venue.location.postalCode + '"';
				break;
			case "parentId":
				var parentId;
				try {
					if (venue.parent)
						(venue.parent.id) ? parentId = venue.parent.id : parentId = "";
				} catch(e) {
					debugLog(e);
				}
				document.forms[i]["parentId"].value = parentId;
				if (parentId !== undefined) {
					var parentIdWidget = dijit.byId(dojo.query("input[name=parentId]")[i].id);
					if (parentIdWidget) parentIdWidget.set("value", parentId || "");
				}
				linha += '&&"' + parentId + '"';
				break;
			case "phone":
				document.forms[i]["phone"].value = venue.contact.phone;
				if (venue.contact.phone !== undefined) {
					var phoneWidget = dijit.byId(dojo.query("input[name=phone]")[i].id);
					if (phoneWidget) phoneWidget.set("value", venue.contact.phone || "");
				}
				linha += '&&"' + venue.contact.phone + '"';
				break;
			case "url":
				document.forms[i]["url"].value = venue.url;
				if (venue.url !== undefined) {
					var urlWidget = dijit.byId(dojo.query("input[name=url]")[i].id);
					if (urlWidget) urlWidget.set("value", venue.url || "");
				}
				linha += '&&"' + venue.url + '"';
				break;
			case "twitter":
				var twitterValue = normalizarRedeSocial(venue.contact.twitter, "twitter");
				document.forms[i]["twitter"].value = twitterValue;
				if (venue.contact.twitter !== undefined) {
					var twitterWidget = dijit.byId(dojo.query("input[name=twitter]")[i].id);
					if (twitterWidget) twitterWidget.set("value", twitterValue);
				}
				linha += '&&"' + twitterValue + '"';
				break;
			case "facebook":
				var facebookValue = obterFacebookDaVenue(venue.contact);
				document.forms[i]["facebook"].value = facebookValue;
				var facebookWidget = dijit.byId(dojo.query("input[name=facebook]")[i].id);
				if (facebookWidget) facebookWidget.set("value", facebookValue);
				linha += '&&"' + facebookValue + '"';
				break;
			case "instagram":
				var instagramValue = normalizarRedeSocial(venue.contact.instagram, "instagram");
				document.forms[i]["instagram"].value = instagramValue;
				if (venue.contact.instagram !== undefined) {
					var instagramWidget = dijit.byId(dojo.query("input[name=instagram]")[i].id);
					if (instagramWidget) instagramWidget.set("value", instagramValue);
				}
				linha += '&&"' + instagramValue + '"';
				break;
			case "venuell":
				//document.forms[i]["venuell"].value = (venue.location.lat + ', ' + venue.location.lng).replace(/undefined/gi, "0.0");
				linha += '&&"' + venue.location.lat + ', ' + venue.location.lng + '"';
				break;
			case "description":
				document.forms[i]["description"].value = venue.description;
				if (venue.description !== undefined) {
					var descriptionWidget = dijit.byId(dojo.query("input[name=description]")[i].id);
					if (descriptionWidget) descriptionWidget.set("value", venue.description || "");
				}
				linha += '&&"' + venue.description + '"';
				//if (venue.verified == true)
					//dijit.byId(dojo.query("input[name=description]")[i].id).attr("readOnly", true);
				break;
			case "menu":
				var menuUrl;
				try {
					if (venue.menu)
						(venue.menu.url) ? menuUrl = venue.menu.url : menuUrl = "";
				} catch(e) {
					debugLog(e);
				}
				document.forms[i]["menu"].value = menuUrl;
				if (menuUrl !== undefined) {
					var menuWidget = dijit.byId(dojo.query("input[name=menu]")[i].id);
					if (menuWidget) menuWidget.set("value", menuUrl || "");
				}
				linha += '&&"' + menuUrl + '"';
				break;
			case "hours":
				linha += '&&""';
				break;
			default:
				break;
			}
			if (document.forms[i].elements[j].value == "undefined")
				dijit.byId(dojo.query("input[name=" + elementName + "]")[i].id).set("value", "");
			//console.log(j, elementName, "adicionado");
		} //else
			//console.log(j, document.forms[i].elements[j].name, "ignorado");
	}
	dojo.byId("result" + i).innerHTML = "";

	// Primeiro habilita todos os campos (remove restrições anteriores)
	habilitarCamposLinha(i);

	// Depois verifica se deve desabilitar baseado nas categorias atuais
	if (venue.categories[0] != undefined) {
		if (venue.categories[0].id == CATEGORIA_HOME)
			desabilitarLinha(i);
		else if ((CATEGORIAS_STATES_MUNICIPALITIES.indexOf(venue.categories[0].id) > -1) ||
			((venue.categories[1] != undefined) && (CATEGORIAS_STATES_MUNICIPALITIES.indexOf(venue.categories[1].id) > -1)) ||
			((venue.categories[2] != undefined) && (CATEGORIAS_STATES_MUNICIPALITIES.indexOf(venue.categories[2].id) > -1))) {
			//console.info("Venue " + i + " dentro de Estado ou Município");
			if (document.forms[i]["address"])
				dijit.byId(dojo.query("input[name=address]")[i].id).setAttribute("disabled", true);
			if (document.forms[i]["crossStreet"])
				dijit.byId(dojo.query("input[name=crossStreet]")[i].id).setAttribute("disabled", true);
			if (document.forms[i]["neighborhood"])
				dijit.byId(dojo.query("input[name=neighborhood]")[i].id).setAttribute("disabled", true);
			if ((document.forms[i]["city"]) && (venue.categories[0].id == CATEGORIA_CITY))
				dijit.byId(dojo.query("input[name=city]")[i].id).setAttribute("disabled", true);
			if (document.forms[i]["phone"])
				dijit.byId(dojo.query("input[name=phone]")[i].id).attr("readOnly", true);
		}
	}
	csv[i + 1] = linha.replace(/undefined/gi, "").split("&&");
	venuellOriginais[i] = document.forms[i]["venuell"].value;

	// Marca esta venue como tendo dados completos se aplicável
	if (permitirEdicao && venuesComDadosCompletos.indexOf(i) === -1) {
		venuesComDadosCompletos.push(i);
	}

	if (venue.categories[0] == undefined) {
		(permitirEdicao) ? dojo.byId("icone" + i).innerHTML = "<a id='catLnk" + i + "' href='javascript:editarCategorias(" + i + ")'><img id=catImg" + i + " src='https://foursquare.com/img/categories_v2/none_bg_32.png' style='height: 22px; width: 22px; margin-left: 0px'></a>" : dojo.byId("icone" + i).innerHTML = "<img id=catImg" + i + " src='https://foursquare.com/img/categories_v2/none_bg_32.png' style='height: 22px; width: 22px; margin-left: 0px'>";
	} else if ((venue.categories[0].id == CATEGORIA_HOME) || (modo == DADOS_PARCIAIS)) {
		dojo.byId("icone" + i).innerHTML = "<img id=catLnk" + i + " src='" + categorias[i].icones.split(",", 1)[0] + "' style='height: 22px; width: 22px; margin-left: 0px'>";
		createTooltip("catLnk" + i, "<span style=\"font-size: 12px\">" + categorias[i].nomes.replace(/,/gi, ", ") + "</span>");
	} else if (venue.id != document.forms[i]["venue"].value) {
		desabilitarLinha(i);
	} else {
		if (permitirEdicao) {
			dojo.byId("icone" + i).innerHTML = "<a id='catLnk" + i + "' href='javascript:editarCategorias(" + i + ")'><img id=catImg" + i + " src='" + categorias[i].icones.split(",", 1)[0] + "' style='height: 22px; width: 22px; margin-left: 0px'></a>";
			createTooltip("catLnk" + i, "<span style=\"font-size: 12px\">" + categorias[i].nomes.replace(/,/gi, ", ") + "</span>");
		} else {
			dojo.byId("icone" + i).innerHTML = "<img id=catLnk" + i + " src='" + categorias[i].icones.split(",", 1)[0] + "' style='height: 22px; width: 22px; margin-left: 0px'>";
			createTooltip("catLnk" + i, "<span style=\"font-size: 12px\">" + categorias[i].nomes.replace(/,/gi, ", ") + "</span>");
		}
	}
	atualizarIconeRede(i, permitirEdicao);
	document.forms[i]["verified"].value = venue.verified;
	document.forms[i]["checkinsCount"].value = venue.stats.checkinsCount;
	document.forms[i]["usersCount"].value = venue.stats.usersCount;
	document.forms[i]["tipCount"].value = venue.stats.tipCount;
	if (venue.likes != undefined)
		document.forms[i]["likesCount"].value = venue.likes.count;
	if ((venue.listed != undefined) && (venue.listed.count != undefined))
		document.forms[i]["listedCount"].value = venue.listed.count;
	if (venue.photos != undefined)
	  document.forms[i]["photosCount"].value = venue.photos.count;
	(venue.closed == undefined) ? document.forms[i]["isClosed"].value = false : document.forms[i]["isClosed"].value = true;
	(venue.private == undefined) ? document.forms[i]["isPrivate"].value = false : document.forms[i]["isPrivate"].value = true;
	(venue.deleted == undefined) ? document.forms[i]["isDeleted"].value = false : document.forms[i]["isDeleted"].value = true;
	if (venue.createdAt != undefined)
		document.forms[i]["createdAt"].value = formattedTime(venue.createdAt);
	var dicaVenue = atualizarDicaVenue(i);
	createTooltip("venLnk" + i, dicaVenue);

	// Sempre adiciona colunas ao CSV (determinaremos formato no final)
	// Temporariamente adiciona formato completo se aplicável, senão parcial
	var estaVenueTemDadosCompletos = (modo == DADOS_COMPLETOS) || (venuesComDadosCompletos.indexOf(i) !== -1);
	anexarSufixoCsv(i, estaVenueTemDadosCompletos);
	if (window.appBootstrap && window.appBootstrap.editHours && !carregarHorasDisponiveis(venue, i)) {
		atualizarTooltipHoras(i);
		carregarHorarioVenue(i, getOauthToken());
	}

	// Normaliza CSV apenas uma vez, quando todas venues foram carregadas (Bug #1 e #2)
	if (totalCarregadas == document.forms.length - totalNaoCarregadas) {
		normalizarCsv();

		if (dojo.query("input[name=selecao]:enabled").length == 0)
			dijit.byId("menuSelecionar").setAttribute('disabled', true);
	}

	window.locais[i] = [(i + 1) + ". " + venue.name, venue.location.lat, venue.location.lng];
	debugInfo("Local " + i + " recuperado!");

	// Atualiza marcadores no mapa quando venue é carregada
	if (window.googleMaps && window.googleMaps.map) {
		window.googleMaps.updateMarkers(window.locais);
		debugInfo("Marcadores atualizados!");
	}

	// Só limpa linhas editadas se for carregamento inicial (não reload)
	// Durante reload, a limpeza é feita seletivamente em executarRecarregamento
	if (!isReloading && totalCarregadas == (document.forms.length - totalNaoCarregadas)) {
		limparLinhasEditadas();
		debugInfo("Marcadores posicionados!");

		// Ativa navegação vertical após todos os campos estarem prontos
		setupVerticalNavigation();
	}
}

function montarArvore(resposta) {
	function ordenarCategoriasRecursivamente(categoriasNoNivel) {
		if (!categoriasNoNivel || !categoriasNoNivel.length) return;
		categoriasNoNivel.sort(function(el1, el2) {
			return compare(el1, el2, "name");
		});
		categoriasNoNivel.forEach(function(categoria) {
			ordenarCategoriasRecursivamente(categoria.categories);
		});
	}
	function transformarCategoria(categoria) {
		var novaCategoria = {
			id: categoria.id,
			name: categoria.name,
			icon: categoria.icon.prefix + "bg_32" + categoria.icon.suffix
		};
		if (categoria.categories && categoria.categories.length) {
			novaCategoria.children = dojo.map(categoria.categories, transformarCategoria);
		}
		return novaCategoria;
	}
	resposta.response.categories.forEach(function(categoriaRaiz) {
		ordenarCategoriasRecursivamente(categoriaRaiz.categories);
	});
	var restructuredData = dojo.map(resposta.response.categories, transformarCategoria);
	JSONText = JSON.stringify(restructuredData);
	//console.log(JSONText);
	atualizarBuscaCategorias(restructuredData);

	// Verifica se widget já existe - se sim, REUTILIZA (não destrói!)
	var existingTree = dijit.byId("treeContainer");
	if (existingTree) {
		// Árvore já existe e está funcional - reutiliza sem destruir
		debugInfo("✅ Árvore de categorias já existe - reutilizando sem destruir.");
		return; // Não precisa recriar
	}

	// Garante que o container DOM existe
	var containerElement = dojo.byId("treeContainer");
	if (!containerElement) {
		// Se o container foi removido, recria ele APÓS o catsContainer (posição correta)
		var catsContainer = dojo.byId("catsContainer");
		if (catsContainer) {
			// Usa dojo.place com "after" para posicionar logo após o catsContainer
			containerElement = dojo.place('<div id="treeContainer"></div>', catsContainer, "after");
			debugInfo("Container DOM #treeContainer recriado após #catsContainer.");
		} else {
			debugInfo("⚠️ Container #catsContainer não encontrado, não é possível recriar árvore.");
			return;
		}
	} else {
		// Limpa o conteúdo HTML residual
		containerElement.innerHTML = "";
	}

	// Cria árvore (primeira vez ou recriação)
	store = new dojo.data.ItemFileReadStore({
		data: {
			"identifier": "id",
			"label": "name",
			"items": restructuredData
		}
	});
	var treeModel = new dijit.tree.ForestStoreModel({
		store: store,
		rootId: "root",
		rootLabel: "Categorias",
		childrenAttrs: ["children"]
	});

	// Cria a árvore usando o container existente (que já tem o ID e CSS corretos)
	var treeWidget = new dijit.Tree({
		model: treeModel,
		showRoot: false,
		onClick: treeOnClick,
		getIconClass: function(/*dojo.data.Item*/ item, /*Boolean*/ opened) {
			var style = document.createElement('style');
			style.type = 'text/css';
			style.innerHTML = '.icon' + item.id + ' { background-image: url(\'' + item.icon + '\'); background-size: 16px 16px; width: 16px; height: 16px; }';
			document.getElementsByTagName('head')[0].appendChild(style);
			return 'icon' + item.id;
		}
	}, "treeContainer");
	treeWidget.startup();
	debugInfo("✅ Árvore de categorias criada/recriada com sucesso.");
}

function treeOnClick(item) {
	if (item.root) return false;
	var nome = store.getLabel(item);
	var result = adicionarCategoriaSelecionada(
		store.getValue(item, "id"),
		nome,
		store.getValue(item, "icon")
	);
	mostrarStatusSelecaoCategoria(result, nome);
	return result === "added";
}

var estadoEdicaoParaRestaurar = null;
var chaveEstadoEdicao = "fmet:editor-state";

function obterIdsDasVenues() {
	var ids = [];
	for (var i = 0; i < document.forms.length; i++) {
		ids.push(document.forms[i].elements.namedItem("venue").value);
	}
	return ids;
}

function obterEstadoEdicaoDaNavegacao() {
	var entradas = window.performance && window.performance.getEntriesByType
		? window.performance.getEntriesByType("navigation")
		: [];
	var navigationType = entradas.length > 0 ? entradas[0].type : "";
	var ehReload = navigationType === "reload";
	var deveRestaurar = navigationType === "back_forward" || ehReload;
	if (!deveRestaurar && window.performance && window.performance.navigation) {
		ehReload = window.performance.navigation.type === 1;
		deveRestaurar = ehReload || window.performance.navigation.type === 2;
	}

	try {
		var salvo = sessionStorage.getItem(chaveEstadoEdicao);
		if (!deveRestaurar || !salvo) {
			if (!deveRestaurar) sessionStorage.removeItem(chaveEstadoEdicao);
			return null;
		}
		var estado = JSON.parse(salvo);
		if (estado.version !== 1 || JSON.stringify(estado.venueIds) !== JSON.stringify(obterIdsDasVenues()) ||
			estado.editChains !== !!(window.appBootstrap && window.appBootstrap.editChains) ||
			!!estado.editHours !== !!(window.appBootstrap && window.appBootstrap.editHours)) {
			sessionStorage.removeItem(chaveEstadoEdicao);
			return null;
		}
		return estado;
	} catch (error) {
		return null;
	}
}

function salvarEstadoEdicao() {
	if (!document.forms.length) return;
	for (var i = 0; i < document.forms.length; i++) {
		var resultadoLinha = dojo.byId("result" + i);
		if (resultadoLinha && resultadoLinha.querySelector("img[src*='loading.gif']")) return;
	}
	var estado = {
		version: 1,
		venueIds: obterIdsDasVenues(),
		editChains: !!(window.appBootstrap && window.appBootstrap.editChains),
		editHours: !!(window.appBootstrap && window.appBootstrap.editHours),
		modo: modo,
		csv: csv,
		categorias: categorias,
		redes: isRedesSelecionada() ? redes : [],
		horarios: window.appBootstrap && window.appBootstrap.editHours ? horarios : [],
		venuesComDadosCompletos: venuesComDadosCompletos,
		linhasEditadas: linhasEditadas,
		venuellOriginais: venuellOriginais,
		locais: window.locais,
		relatorio: relatorio,
		failedRequests: failedRequests,
		rows: []
	};
	for (var i = 0; i < document.forms.length; i++) {
		var form = document.forms[i];
		var fields = [];
		for (var j = 0; j < form.elements.length; j++) {
			var field = form.elements[j];
			fields.push({
				value: field.value,
				checked: field.checked,
				disabled: field.disabled,
				readOnly: field.readOnly
			});
		}
		estado.rows.push({
			fields: fields,
			className: dojo.byId("linha" + i).className,
			categoryHtml: dojo.byId("icone" + i).innerHTML,
			chainHtml: isRedesSelecionada() && dojo.byId("chainIcone" + i) ? dojo.byId("chainIcone" + i).innerHTML : null,
			resultHtml: dojo.byId("result" + i).innerHTML
		});
	}
	try {
		sessionStorage.setItem(chaveEstadoEdicao, JSON.stringify(estado));
	} catch (error) {
		debugLog("⚠️ Não foi possível salvar o estado do editor para o retorno do navegador.", error);
	}
}

function restaurarEstadoEdicao(estado) {
	var redesHabilitadas = isRedesSelecionada();
	modo = estado.modo;
	csv = estado.csv || [];
	if (!redesHabilitadas) removerColunasRedesDoCsv();
	categorias = estado.categorias || [];
	redes = redesHabilitadas ? (estado.redes || []).map(function(rede) { return new Rede(obterItensRede(rede)); }) : [];
	horarios = window.appBootstrap && window.appBootstrap.editHours && estado.editHours ? (estado.horarios || []) : [];
	requisicoesHorarios = [];
	venuesComDadosCompletos = estado.venuesComDadosCompletos || [];
	linhasEditadas = estado.linhasEditadas || [];
	venuellOriginais = estado.venuellOriginais || [];
	window.locais = estado.locais || [];
	relatorio = estado.relatorio || [];
	failedRequests = estado.failedRequests || {};
	totalCarregadas = document.forms.length;
	totalNaoCarregadas = 0;

	for (var i = 0; i < estado.rows.length; i++) {
		var form = document.forms[i];
		var linha = dojo.byId("linha" + i);
		var row = estado.rows[i];
		for (var j = 0; j < row.fields.length && j < form.elements.length; j++) {
			var field = form.elements[j];
			var savedField = row.fields[j];
			var widget = field.id ? dijit.byId(field.id) : null;
			if (field.type === "checkbox" && widget) {
				widget.set("checked", savedField.checked, false);
			} else if (widget && typeof widget.set === "function") {
				widget.set("value", savedField.value, false);
			} else {
				field.value = savedField.value;
			}
			field.disabled = savedField.disabled;
			field.readOnly = savedField.readOnly;
		}
		linha.className = row.className;
		dojo.byId("icone" + i).innerHTML = row.categoryHtml;
		var chainIcone = dojo.byId("chainIcone" + i);
		if (chainIcone && !redesHabilitadas) {
			chainIcone.style.display = "none";
			chainIcone.innerHTML = "";
		} else if (chainIcone) {
			var chainItems = obterItensRede(redes[i]);
			renderizarIconeRede(chainIcone, i, chainItems[0] || null, true, chainItems.length ? 1 : 0.4);
		}
		dojo.byId("result" + i).innerHTML = row.resultHtml;
		if (window.appBootstrap && window.appBootstrap.editHours && !horarios[i])
			carregarHorarioVenue(i, getOauthToken());
		else if (window.appBootstrap && window.appBootstrap.editHours)
			atualizarTooltipHoras(i);

		var categoryTarget = dojo.byId("catLnk" + i) ? "catLnk" + i : (dojo.byId("catImg" + i) ? "catImg" + i : null);
		if (categoryTarget) {
			createTooltip(categoryTarget, "<span style=\"font-size: 12px\">" + (dojo.byId("cna" + i).value || "").replace(/,/gi, ", ") + "</span>");
		}
		if (dojo.byId("venLnk" + i)) createTooltip("venLnk" + i, atualizarDicaVenue(i));
		if (redesHabilitadas && redes[i]) {
			atualizarCamposRedes(i);
			if (dojo.byId("chainIcone" + i)) atualizarTooltipRedes(i);
		}
	}

	linhasSelecionadas = dojo.query("input[name=selecao]:checked");
	totalSelecionadas = linhasSelecionadas.length;
	if (dijit.byId("saveButton")) dijit.byId("saveButton").set("disabled", linhasEditadas.length === 0);
	if (dijit.byId("reloadButton")) dijit.byId("reloadButton").setAttribute("disabled", false);
	if (dijit.byId("menuSinalizar")) atualizarItensMenuMais();
	if (dijit.byId("menuItemExportarRelatorio")) {
		dijit.byId("menuItemExportarRelatorio").setAttribute("disabled", relatorio.length === 0);
	}
	if (modo === DADOS_COMPLETOS) {
		var categoriasSalvas = localStorage.getItem(fsqObterChaveCategorias());
		if (categoriasSalvas) {
			try {
				montarArvore(JSON.parse(categoriasSalvas));
			} catch (error) {
				carregarListaCategorias();
			}
		} else {
			carregarListaCategorias();
		}
	}
	atualizarMarcadoresLocais();
	setupVerticalNavigation();
	debugInfo("Estado anterior do editor restaurado.");
}

function atualizarMarcadoresLocais() {
	if (window.googleMaps && window.googleMaps.map && window.locais && window.locais.length > 0) {
		window.googleMaps.updateMarkers(window.locais);
	}
}

window.addEventListener("pagehide", salvarEstadoEdicao);
window.addEventListener("pageshow", function(event) {
	if (!event.persisted) return;
	try {
		var estado = JSON.parse(sessionStorage.getItem(chaveEstadoEdicao) || "null");
		if (!estado || JSON.stringify(estado.venueIds) !== JSON.stringify(obterIdsDasVenues())) return;
		for (var i = 0; i < estado.rows.length; i++) {
			var checkbox = document.forms[i].elements.namedItem("selecao");
			var savedCheckbox = estado.rows[i].fields[0];
			var widget = checkbox && dijit.byId(checkbox.id);
			if (widget && savedCheckbox) widget.set("checked", savedCheckbox.checked, false);
		}
		linhasSelecionadas = dojo.query("input[name=selecao]:checked");
		if (dijit.byId("menuSinalizar")) atualizarItensMenuMais();
	} catch (error) {}
});

function carregarDadosVenues() {
	var venue;
	var linhas = document.forms.length;
	var token = getOauthToken();

	if (!token)
		return handleMissingOauthToken("carregar os locais");
	if (estadoEdicaoParaRestaurar) {
		var estado = estadoEdicaoParaRestaurar;
		estadoEdicaoParaRestaurar = null;
		restaurarEstadoEdicao(estado);
		try {
			sessionStorage.removeItem(chaveEstadoEdicao);
		} catch (error) {}
		return;
	}

	//if (localStorage && localStorage.getItem('venues'))
		//json = JSON.parse(localStorage.getItem('venues'));
	if (json == "") {
		debugInfo("Recuperando dados completos das venues...");
		modo = DADOS_COMPLETOS;
		for (i = 0; i < linhas; i++) {
			venue = document.forms[i]["venue"].value;
			xmlhttpRequest("GET", "https://api.foursquare.com/v2/venues/" + venue + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO, "load", null, i);
			dojo.byId("result" + i).innerHTML = "<img src='img/loading.gif' alt='Recuperando dados...'>";
		}
		var d = new Date();
		d.setHours(0, 0, 0, 0);
		if ((!localStorage.getItem(fsqObterChaveCategorias())) || (d > dojo.cookie(fsqObterCookieCategorias())))
			carregarListaCategorias();
		else {
			var resposta = JSON.parse(localStorage.getItem(fsqObterChaveCategorias()));
			montarArvore(resposta);
			debugInfo("Categorias recuperadas do localStorage!");
		}
	} else {
		debugInfo("Recuperando dados parciais das venues...");
		modo = DADOS_PARCIAIS;
		for (i = 0; i < linhas; i++) {
			atualizarTabela(json.response.venues[i], i);
			//console.info("Venue " + i + " recuperada via JSON!");
		}
		debugInfo("Dados parciais das venues recuperados via JSON!");
	}
}

/**
 * Normaliza estrutura do CSV para garantir consistência entre venues com dados parciais e completos
 * - Insere coluna categoryId se necessário
 * - Normaliza todas as linhas para formato completo (24 colunas) ou parcial (14 colunas)
 * - Pode ser chamada após carregamento inicial ou após recarregamento de venues
 */
function normalizarCsv() {
	// Verifica se há pelo menos um venue com dados completos
	var temAlgumComDadosCompletos = (modo == DADOS_COMPLETOS) || (venuesComDadosCompletos.length > 0);
	var deveIncluirRedesNoCsv = deveIncluirColunasRedesCsv();

	debugLog('🔧 Normalização CSV iniciada:', {
		modo: modo,
		venuesComDadosCompletos: venuesComDadosCompletos.length,
		venuesComDadosCompletosArray: venuesComDadosCompletos,
		temAlgumComDadosCompletos: temAlgumComDadosCompletos,
		deveIncluirRedesNoCsv: deveIncluirRedesNoCsv,
		headerAntes: csv[0].slice(0, 5).join(', ') + '...',
		headerLength: csv[0].length
	});

	if (temAlgumComDadosCompletos) {
		// PASSO 1: Insere categoryId se necessário
		var headerTemCategoryId = (csv[0].length > 1 && csv[0][1] === "categoryId");
		debugLog('📋 Header tem categoryId?', headerTemCategoryId, '| Header:', csv[0].slice(0, 5));

		if (!headerTemCategoryId) {
			// Insere categoryId no header (posição 1, logo após "venue")
			csv[0].splice(1, 0, "categoryId");
			debugLog('✅ CategoryId inserido no header. Novo header:', csv[0].slice(0, 5));

			// Insere categoryId em cada linha conforme seu tipo
			var linhasAtualizadas = 0;
			for (var k = 0; k < document.forms.length; k++) {
				if (csv[k + 1]) {
					// Verifica se ESTA linha específica foi recarregada (tem dados completos)
					var foiRecarregada = venuesComDadosCompletos.indexOf(k) !== -1;

					if (foiRecarregada) {
						// Linha recarregada JÁ TEM categoryId (adicionado na linha 791), não insere
						debugLog('  → Linha', k, 'JÁ tem categoryId (recarregada), pulando');
					} else {
						// Linha parcial: insere categoria principal se disponível
						var categoryIdValue = "";
						if (categorias[k] && categorias[k].ids) {
							// Pega apenas a primeira categoria (principal)
							categoryIdValue = categorias[k].ids.split(",")[0] || "";
						}
						csv[k + 1].splice(1, 0, categoryIdValue);
						linhasAtualizadas++;
						debugLog('  → Linha', k, 'recebeu categoryId (parcial):', categoryIdValue || '(vazio)');
					}
				}
			}
			debugLog('✅ CategoryId inserido em', linhasAtualizadas, 'linhas parciais');
		}

		// Insere venueChainId apenas se deveIncluirRedesNoCsv
		if (deveIncluirRedesNoCsv) {
			var headerTemVenueChainId = (csv[0].indexOf("venueChainId") !== -1);
			if (!headerTemVenueChainId) {
				var catPos = csv[0].indexOf("categoryId");
				var chainInsertPos = (catPos !== -1) ? catPos + 1 : 1;
				csv[0].splice(chainInsertPos, 0, "venueChainId");
				for (var k = 0; k < document.forms.length; k++) {
					if (csv[k + 1]) {
						var chainIdValue = (redes[k] && redes[k].ids) ? redes[k].ids : "";
						csv[k + 1].splice(chainInsertPos, 0, chainIdValue ? '"' + chainIdValue + '"' : '""');
					}
				}
				debugLog('✅ venueChainId inserido no header e linhas do CSV');
			}
		} else {
			removerColunasRedesDoCsv();
			debugLog('ℹ️ Colunas de redes removidas do CSV pois redes não foi selecionada');
		}

		// PASSO 2: Adiciona colunas finais ao header (verifica se já foi feito)
		var jaTemColunasFinais = (csv[0].indexOf("createdAt") !== -1);
		if (!jaTemColunasFinais) {
			// Verifica se header já tem as 3 colunas parciais (checkins, users, tips)
			var temColunasParciais = (csv[0].indexOf("checkins") !== -1);

			if (temColunasParciais) {
				// Remove as 3 colunas parciais do final do header antes de adicionar as colunas completas
				debugLog('📋 Header tem colunas parciais, removendo para substituir por completas');
				// Encontra índice de "checkins" e remove dali até o final
				var indexCheckins = csv[0].indexOf("checkins");
				csv[0] = csv[0].slice(0, indexCheckins);
			}

			// Adiciona colunas completas ao HEADER (categorias e redes vêm ANTES das métricas)
			var colunasExtras = ["primaryCategoryId", "addCategoryIds", "removeCategoryIds"];
			if (deveIncluirRedesNoCsv) {
				colunasExtras.push("primaryVenueChainId", "addVenueChainIds", "removeVenueChainIds");
			}
			colunasExtras.push("createdAt", "checkins", "users", "tips", "likes", "listed", "photos", "closed", "private", "deleted");
			csv[0] = csv[0].concat(colunasExtras);

			// Normaliza APENAS as linhas parciais (que ainda não têm as colunas completas)
			var todasComDadosCompletos = (modo == DADOS_COMPLETOS && venuesComDadosCompletos.length === 0);
			var linhasNormalizadas = 0;

			if (!todasComDadosCompletos) {
				// Há mix de parciais e completas (ou apenas recarregadas)
				for (var k = 0; k < document.forms.length; k++) {
					var foiRecarregada = venuesComDadosCompletos.indexOf(k) !== -1;

					if (!foiRecarregada && csv[k + 1]) {
						// Esta linha tem apenas 3 colunas no final (checkins, users, tips)
						csv[k + 1] = csv[k + 1].slice(0, -3);
						var colunasLinha = ["", "", ""]; // primaryCategoryId, addCategoryIds, removeCategoryIds
						if (deveIncluirRedesNoCsv) {
							colunasLinha.push("", "", ""); // primaryVenueChainId, addVenueChainIds, removeVenueChainIds
						}
						colunasLinha.push(
							"",                   // createdAt (vazio)
							document.forms[k]["checkinsCount"].value,
							document.forms[k]["usersCount"].value,
							document.forms[k]["tipCount"].value,
							"", "", "", "", "", "" // likes, listed, photos, closed, private, deleted (vazios)
						);
						csv[k + 1] = csv[k + 1].concat(colunasLinha);
						linhasNormalizadas++;
					}
				}
			} else {
				debugLog('✅ Todas venues carregadas com dados completos desde início, linhas já têm colunas completas');
			}
			debugLog('✅ Colunas finais adicionadas:', {
				headerColunas: csv[0].length,
				headerFinal: csv[0].slice(-5).join(', ') + ' (últimas 5)',
				linhasNormalizadas: linhasNormalizadas,
				primeiraLinhaExemplo: csv[1] ? csv[1].length + ' colunas' : 'N/A'
			});
		} else {
			debugLog('⚠️ Colunas finais já adicionadas, pulando');
		}
	} else {
		// Todas têm apenas dados parciais
		// categoryId NÃO é adicionada no modo parcial sem reload.
		// venueChainId: adicionada APENAS se "Redes" estava selecionado na tela principal!
		if (isRedesSelecionada()) {
			var headerTemVenueChainId = (csv[0].indexOf("venueChainId") !== -1);
			if (!headerTemVenueChainId) {
				csv[0].splice(1, 0, "venueChainId");
				for (var k = 0; k < document.forms.length; k++) {
					if (csv[k + 1]) {
						var chainVal = (redes[k] && redes[k].ids) ? redes[k].ids : "";
						csv[k + 1].splice(1, 0, chainVal ? '"' + chainVal + '"' : '""');
					}
				}
				debugLog('✅ venueChainId inserido no CSV parcial pois "Redes" estava selecionado');
			}
		} else {
			removerColunasRedesDoCsv();
			debugLog('ℹ️ venueChainId NÃO incluído no CSV parcial pois "Redes" não foi selecionado');
		}

		var jaTemColunasParciais = (csv[0].indexOf("checkins") !== -1);
		if (!jaTemColunasParciais) {
			csv[0] = csv[0].concat("checkins", "users", "tips");
			debugLog('✅ CSV mantido em modo parcial (3 colunas)');
		}
	}
}

/**
 * Recarrega dados das venues da API Foursquare
 * - Se houver venues selecionadas, recarrega apenas as selecionadas
 * - Se não houver seleções, recarrega todas
 * - Verifica se há edições não salvas antes de proceder
 * - Sempre força carregamento completo (DADOS_COMPLETOS)
 * - Atualiza localStorage e marcadores do Google Maps
 * @param {number} [excluirIndice] - Índice da venue a ser excluída do recarregamento (opcional)
 */
function recarregarDadosVenues(excluirIndice) {
	// Verifica se há edições não salvas
	if (linhasEditadas.length > 0) {
		// Verifica se há seleções
		var checkboxesSelecionados = dojo.query("input[name=selecao]:checked");
		var totalSelecionadas = checkboxesSelecionados.length;

		var numEdicoes = linhasEditadas.length;

		// Se houver seleções, conta apenas as editadas que estão selecionadas
		if (totalSelecionadas > 0) {
			var edicoesNaSelecionadas = 0;
			checkboxesSelecionados.forEach(function(checkbox) {
				var venueIndex = parseInt(dijit.byId(checkbox.id).value);
				if (linhasEditadas.indexOf(venueIndex) !== -1) {
					edicoesNaSelecionadas++;
				}
			});
			numEdicoes = edicoesNaSelecionadas;
		}

		// Só exibe mensagem se houver edições pendentes nos locais selecionados
		if (numEdicoes > 0) {
			var mensagem = "Você tem " + numEdicoes + (numEdicoes > 1 ? " edições" : " edição") + " não " + (numEdicoes > 1 ? "salvas" : "salva") + " nos " + (totalSelecionadas > 0 ? "locais selecionados" : "locais") + ". Recarregar descartará todas as alterações. Deseja continuar?";
			dojo.byId("reloadMessage").innerHTML = mensagem;

			// Configura ação do botão de confirmação
			var confirmButton = dijit.byId("confirmReloadButton");
			if (confirmButton._connections) {
				dojo.forEach(confirmButton._connections, dojo.disconnect);
			}
			confirmButton.onClick = function() {
				dijit.byId("dlg_reload").hide();
				executarRecarregamento(excluirIndice);
			};

			dijit.byId("dlg_reload").show();
		} else {
			// Não há edições nos locais selecionados, recarrega diretamente
			executarRecarregamento(excluirIndice);
		}
	} else {
		executarRecarregamento(excluirIndice);
	}
}

/**
 * Executa o recarregamento efetivo dos dados
 * @param {number} [excluirIndice] - Índice da venue a ser excluída do recarregamento (opcional)
 */
function executarRecarregamento(excluirIndice) {
	var token = getOauthToken();

	if (!token)
		return handleMissingOauthToken("recarregar os locais");

	// Determina quais venues recarregar
	var venuesParaRecarregar = [];
	var checkboxesSelecionados = dojo.query("input[name=selecao]:checked");
	var totalSelecionadas = checkboxesSelecionados.length;

	if (totalSelecionadas > 0) {
		// Recarrega apenas as selecionadas
		checkboxesSelecionados.forEach(function(checkbox) {
			var venueIndex = parseInt(dijit.byId(checkbox.id).value);
			// Exclui o índice especificado se fornecido
			if (excluirIndice === undefined || venueIndex !== excluirIndice) {
				venuesParaRecarregar.push(venueIndex);
			}
		});
		debugInfo("Recarregando " + venuesParaRecarregar.length + " loca" + (venuesParaRecarregar.length > 1 ? "is" : "l") + " selecionado" + (venuesParaRecarregar.length > 1 ? "s" : "") + "...");
	} else {
		// Recarrega todas
		for (var i = 0; i < document.forms.length; i++) {
			// Exclui o índice especificado se fornecido
			if (excluirIndice === undefined || i !== excluirIndice) {
				venuesParaRecarregar.push(i);
			}
		}
		var mensagemLog = excluirIndice !== undefined
			? "Recarregando " + venuesParaRecarregar.length + " loca" + (venuesParaRecarregar.length > 1 ? "is" : "l") + " (exceto o local de origem)..."
			: "Recarregando todos os " + venuesParaRecarregar.length + " locais...";
		debugInfo(mensagemLog);
	}

	// Salva estado dos checkboxes antes do reload
	var estadoCheckboxes = {};
	dojo.query("input[name=selecao]").forEach(function(checkbox) {
		estadoCheckboxes[checkbox.id] = dijit.byId(checkbox.id).checked;
	});

	// Salva posição do scroll
	var scrollTop = window.pageYOffset || document.documentElement.scrollTop;

	// Configura progress bar
	totalCarregadas = 0;
	totalNaoCarregadas = 0;
	var totalParaRecarregar = venuesParaRecarregar.length;
	dijit.byId("saveProgress").update({maximum: totalParaRecarregar, progress: 0});

	var tituloModal = "Recarregando " + totalParaRecarregar + " loca" + (totalParaRecarregar > 1 ? "is" : "l") + "...";
	dijit.byId("dlg_save").set("title", tituloModal);
	dijit.byId("dlg_save").show();

	// Desabilita botões durante recarregamento
	dijit.byId("saveButton").setAttribute("disabled", true);
	dijit.byId("reloadButton").setAttribute("disabled", true);

	// Remove indicadores visuais apenas das linhas que serão recarregadas
	for (var idx = 0; idx < venuesParaRecarregar.length; idx++) {
		var venueIdx = venuesParaRecarregar[idx];
		horarios[venueIdx] = null;
		requisicoesHorarios[venueIdx] = null;
		var linhaElement = dojo.byId("linha" + venueIdx);
		if (linhaElement) {
			dojo.removeClass(linhaElement, "edited");
			dojo.removeClass(linhaElement, "error"); // Remove erro também
		}
		// Remove do array de linhas editadas
		var posicaoEditada = linhasEditadas.indexOf(venueIdx);
		if (posicaoEditada !== -1) {
			linhasEditadas.splice(posicaoEditada, 1);
		}
	}

	// Limpa cache JSON para forçar dados completos
	json = "";
	if (localStorage) {
		localStorage.removeItem('venues');
		localStorage.removeItem('venuesComDadosCompletos');
	}

	// Força modo DADOS_COMPLETOS
	modo = DADOS_COMPLETOS;

	// Carrega categorias se necessário (habilita edição)
	var d = new Date();
	d.setHours(0, 0, 0, 0);
	if ((!localStorage.getItem(fsqObterChaveCategorias())) || (d > dojo.cookie(fsqObterCookieCategorias()))) {
		carregarListaCategorias();
	} else {
		var resposta = JSON.parse(localStorage.getItem(fsqObterChaveCategorias()));
		montarArvore(resposta);
		debugInfo("Categorias recuperadas do localStorage!");
	}

	// Contador para progresso
	var carregadasNoReload = 0;

	// Recarrega cada venue
	venuesParaRecarregar.forEach(function(venueIndex) {
		var venue = document.forms[venueIndex]["venue"].value;
		dojo.byId("result" + venueIndex).innerHTML = "<img src='img/loading.gif' alt='Recarregando dados...'>";

		// Marca que esta linha está sendo recarregada (para habilitar categorias depois)
		document.forms[venueIndex].setAttribute('data-reloading', 'true');

		// Faz requisição à API
		xmlhttpRequest("GET", "https://api.foursquare.com/v2/venues/" + venue + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO, "reload", null, venueIndex);
	});

	// Monitora conclusão do reload (a atualização de progresso é feita via xmlhttpRequest callback)
	var checkReloadComplete = setInterval(function() {
		var totalProcessadas = totalCarregadas + totalNaoCarregadas;
		dijit.byId("saveProgress").update({progress: totalProcessadas});

		if (totalProcessadas >= totalParaRecarregar) {
			clearInterval(checkReloadComplete);

			// Restaura estado dos checkboxes
			setTimeout(function() {
				for (var checkboxId in estadoCheckboxes) {
					if (dijit.byId(checkboxId)) {
						dijit.byId(checkboxId).setChecked(estadoCheckboxes[checkboxId]);
					}
				}

				// Remove marcação de recarregamento das linhas
				venuesParaRecarregar.forEach(function(venueIndex) {
					document.forms[venueIndex].removeAttribute('data-reloading');
				});

				// Restaura posição do scroll
				window.scrollTo(0, scrollTop);
			}, 100);

			// Atualiza marcadores do Google Maps
			if (window.googleMaps && window.googleMaps.map && window.locais.length > 0) {
				debugInfo("Atualizando marcadores do mapa...");
				window.googleMaps.updateMarkers(window.locais);
			}

			// Normaliza CSV após recarregamento (para garantir consistência entre parciais e completos)
			debugLog('🔄 Executando normalização após reload...');
			normalizarCsv();

			// Exibe mensagem final
			var mensagemFinal = "Recarregamento concluído!";
			if (totalNaoCarregadas > 0) {
				mensagemFinal += " (" + totalNaoCarregadas + " falha" + (totalNaoCarregadas > 1 ? "s" : "") + ")";
			}
			dijit.byId("dlg_save").set("title", mensagemFinal);

			// Habilita botões após conclusão
			dijit.byId("saveButton").setAttribute("disabled", false);
			dijit.byId("reloadButton").setAttribute("disabled", false);

			debugInfo("✅ " + mensagemFinal);

			// Fecha modal após 2 segundos
			setTimeout(function() {
				dijit.byId("dlg_save").hide();
			}, 2000);
		}
	}, 100);
}

function salvarVenues() {
	var token = getOauthToken();

	if (!token)
		return handleMissingOauthToken("salvar as alterações");

	totalEditadas = 0;
	totalParaSalvar = linhasEditadas.length;
	totalProgresso = 0;
	totalTimeout = 0;
	dijit.byId("saveProgress").update({maximum: totalParaSalvar, progress: totalEditadas});
	(totalParaSalvar > 1) ? dijit.byId("dlg_save").set("title", "Salvando " + totalParaSalvar + " locais...") : dijit.byId("dlg_save").set("title", "Salvando 1 local...");
	dijit.byId("dlg_save").show();
	dijit.byId("saveButton").setAttribute("disabled", true);
	dijit.byId("reloadButton").setAttribute("disabled", true);
	var i, venueId, dados, elementName;
	debugInfo("Enviando dados...");
	for (l = 0; l < totalParaSalvar; l++) {
		i = linhasEditadas[l];
		dados = "oauth_token=" + token;
		var length = document.forms[i].elements.length;
		for (j = columnsStartIndex; j < length; j++) {
			elementName = document.forms[i].elements[j].name;
			if (document.forms[i].elements[j].type == "text") {
				//console.log(elementName + ' adicionado');
				if ((['name', 'address', 'crossStreet', 'neighborhood', 'city', 'state', 'zip', 'parentId', 'phone', 'url', 'twitter', 'instagram'].indexOf(elementName) > -1) && (dojo.query("input[name=" + elementName + "]")[i].disabled != true) && (document.forms[i][elementName].readOnly == false)) {
					var valorCampo = document.forms[i].elements[j].value;
					if (elementName == "twitter" || elementName == "instagram") {
						valorCampo = normalizarRedeSocial(valorCampo, elementName);
						document.forms[i].elements[j].value = valorCampo;
					}
					dados += "&" + elementName + "=" + encodeURIComponent(valorCampo);
				} else if (elementName == "facebook") {
					var facebookUsername = normalizarRedeSocial(document.forms[i].elements[j].value, "facebook");
					document.forms[i].elements[j].value = facebookUsername;
					if ((facebookUsername != null) && (facebookUsername != ""))
						dados += "&facebookUrl=" + encodeURIComponent("facebook.com/" + facebookUsername);
				} else if ((elementName == "description") && (document.forms[i]["description"].readOnly == false)) {
					var index = csv[0].indexOf("description");
					dados += "&description=" + encodeURIComponent(csv[i + 1][index].slice(1, -1));
				} else if (elementName == "menu") {
						dados += "&menuUrl=" + encodeURIComponent(document.forms[i].elements[j].value);
				}
			} //else
				//console.log(elementName + ' ignorado');
		}
		var ll = document.forms[i]["venuell"].value;
		if (horarios[i] && horarios[i].pendente)
			dados += "&hours=" + encodeURIComponent(horarios[i].valor);
		if ((ll != null) && (ll != "") && (ll != venuellOriginais[i]))
			dados += "&venuell=" + encodeURIComponent(ll.replace(/ /g, ""));

		// Verifica se esta venue tem dados completos (modo global OU venue individual recarregada)
		var estaVenueTemDadosCompletos = (modo == DADOS_COMPLETOS) || (venuesComDadosCompletos.indexOf(i) !== -1);

		debugLog('🔍 salvarVenues - Venue', i, ':', {
			modo: modo,
			modoString: modo == DADOS_COMPLETOS ? 'DADOS_COMPLETOS' : 'DADOS_PARCIAIS',
			venuesComDadosCompletos: venuesComDadosCompletos,
			indiceDentroArray: venuesComDadosCompletos.indexOf(i),
			estaVenueTemDadosCompletos: estaVenueTemDadosCompletos,
			categoryIdValue: document.forms[i]["categoryId"].value
		});

		if (estaVenueTemDadosCompletos) {
			var categoryIds = document.forms[i]["categoryId"].value;
			debugLog('📋 Processando categorias para venue', i, '- categoryIds:', categoryIds);

			if ((categoryIds != null) && (categoryIds != "")) {
				// LÊ DO CSV as colunas já calculadas por processarEdicaoCategorias()
				// (não recalcula pois categorias[i].ids já foi sobrescrito com novos valores)
				var indexPrimaryCategoryId = csv[0].indexOf("primaryCategoryId");
				var indexRemoveCategoryIds = csv[0].indexOf("removeCategoryIds");
				var indexAddCategoryIds = csv[0].indexOf("addCategoryIds");

				debugLog('🔍 Índices CSV:', {
					primaryCategoryId: indexPrimaryCategoryId,
					removeCategoryIds: indexRemoveCategoryIds,
					addCategoryIds: indexAddCategoryIds
				});

				// Remove aspas dos valores do CSV
				var primaryFromCsv = (indexPrimaryCategoryId !== -1 && csv[i + 1][indexPrimaryCategoryId])
					? csv[i + 1][indexPrimaryCategoryId].replace(/"/g, '')
					: '';
				var removeFromCsv = (indexRemoveCategoryIds !== -1 && csv[i + 1][indexRemoveCategoryIds])
					? csv[i + 1][indexRemoveCategoryIds].replace(/"/g, '')
					: '';
				var addFromCsv = (indexAddCategoryIds !== -1 && csv[i + 1][indexAddCategoryIds])
					? csv[i + 1][indexAddCategoryIds].replace(/"/g, '')
					: '';

				debugLog('📊 Valores do CSV venue', i, ':', {
					primaryCategoryId: primaryFromCsv,
					removeCategoryIds: removeFromCsv,
					addCategoryIds: addFromCsv
				});

				// Adiciona parâmetros aos dados do POST
				if (removeFromCsv != '') {
					dados += "&removeCategoryIds=" + removeFromCsv;
					debugLog('✅ removeCategoryIds adicionado:', removeFromCsv);
				}
				if (primaryFromCsv != '') {
					dados += "&primaryCategoryId=" + primaryFromCsv;
					debugLog('✅ primaryCategoryId adicionado:', primaryFromCsv);
				}
				if (addFromCsv != '') {
					dados += "&addCategoryIds=" + addFromCsv;
					debugLog('✅ addCategoryIds adicionado:', addFromCsv);
				}
			} else {
				debugLog('⚠️ categoryIds vazio ou null para venue', i);
			}
		} else {
			debugLog('⚠️ Venue', i, 'NÃO tem dados completos - categorias NÃO serão processadas');
		}

		// Processa redes para esta venue
		var indexPrimaryChainId = csv[0].indexOf("primaryVenueChainId");
		var indexRemoveChainIds = csv[0].indexOf("removeVenueChainIds");
		var indexAddChainIds = csv[0].indexOf("addVenueChainIds");

		if (indexPrimaryChainId !== -1 || indexRemoveChainIds !== -1 || indexAddChainIds !== -1) {
			var primaryChainFromCsv = (indexPrimaryChainId !== -1 && csv[i + 1][indexPrimaryChainId])
				? csv[i + 1][indexPrimaryChainId].replace(/"/g, '') : '';
			var removeChainFromCsv = (indexRemoveChainIds !== -1 && csv[i + 1][indexRemoveChainIds])
				? csv[i + 1][indexRemoveChainIds].replace(/"/g, '') : '';
			var addChainFromCsv = (indexAddChainIds !== -1 && csv[i + 1][indexAddChainIds])
				? csv[i + 1][indexAddChainIds].replace(/"/g, '') : '';

			if (removeChainFromCsv != '') {
				dados += "&removeVenueChainIds=" + removeChainFromCsv;
				debugLog('✅ removeVenueChainIds adicionado:', removeChainFromCsv);
			}
			if (primaryChainFromCsv != '') {
				dados += "&primaryVenueChainId=" + primaryChainFromCsv;
				debugLog('✅ primaryVenueChainId adicionado:', primaryChainFromCsv);
			}
			if (addChainFromCsv != '') {
				dados += "&addVenueChainIds=" + addChainFromCsv;
				debugLog('✅ addVenueChainIds adicionado:', addChainFromCsv);
			}
		}

		var comentario = encodeURIComponent(dijit.byId("textareaComment").value);
		if (comentario != "")
			dados += "&comment=" + comentario;
		dados += "&v=" + DATA_VERSIONAMENTO;
		venueId = document.forms[i]["venue"].value;
		console.group("venue=" + venueId + " (" + i + ")");
		debugLog(dados);
		console.groupEnd();
		var acao = "proposeedit";
		xmlhttpRequest("POST", "https://api.foursquare.com/v2/venues/" + venueId + "/" + acao, "edit", dados, i);
		dojo.byId("result" + i).innerHTML = "<img src='img/loading.gif' alt='Enviando dados...'>";
	}
	debugInfo("Dados enviados!");
}

function sinalizarVenues(problema) {
	var token = getOauthToken();

	if (!token)
		return handleMissingOauthToken("sinalizar os locais");

	linhaVenueComMaisCheckins = -1;
	//dojo.query("input[name=selecao]:checked").forEach("console.log(dijit.byId(item.id).value)");
	linhasSelecionadas = dojo.query("input[name=selecao]:checked");
	totalSinalizadas = 0;
	if (problema == "duplicate") {
		/*** Verifica qual a venue que possui mais check-ins ***/
		var linhaComMaisCheckins = 0;
		var checkinsCount = parseInt(dojo.byId("vcc" + linhasSelecionadas[linhaComMaisCheckins].value).value);
		var venueId = document.forms[linhasSelecionadas[linhaComMaisCheckins].value]["venue"].value;
		var checkins = 0;
		for (l = 1; l < totalSelecionadas; l++) {
			checkins = parseInt(dojo.byId("vcc" + linhasSelecionadas[l].value).value);
			if (checkins > checkinsCount) {
				linhaComMaisCheckins = l;
				checkinsCount = checkins;
				venueId = document.forms[linhasSelecionadas[linhaComMaisCheckins].value]["venue"].value;
			}
		}
		linhaVenueComMaisCheckins = parseInt(linhasSelecionadas[linhaComMaisCheckins].value);
		linhasSelecionadas.splice(linhaComMaisCheckins, 1);
		totalParaSinalizar = totalSelecionadas - 1;
	} else {
		totalParaSinalizar = totalSelecionadas;
	}

	totalProgresso = 0;
	totalTimeout = 0;
	dijit.byId("saveProgress").update({maximum: totalParaSinalizar, progress: totalSinalizadas});
	(totalParaSinalizar > 1) ? dijit.byId("dlg_save").set("title", "Sinalizando " + totalParaSinalizar + " locais...") : dijit.byId("dlg_save").set("title", "Sinalizando 1 local...");
	dijit.byId("dlg_save").show();
	dijit.byId("menuSinalizar").setAttribute("disabled", true);
	debugInfo("Enviando dados...");

	var l = 0;
	var linhas = linhasSelecionadas.slice(0);
	function sinalizar(delayTime) {
		setTimeout(function () {
			var venue, dados, acao, comentario;
			var i = linhas[l].value;
			venue = document.forms[i]["venue"].value;
			dados = "oauth_token=" + token;
			if (problema == "home_remove") {
				dados += "&removeCategoryIds=" + CATEGORIA_HOME;
				acao = "proposeedit";
			} else {
				dados += "&problem=" + problema;
				acao = "flag";
			}
			comentario = encodeURIComponent(dijit.byId("textareaComment").value);
			dados += "&comment=" + comentario + "&v=" + DATA_VERSIONAMENTO;
			if (problema == "duplicate") {
				dados += "&venueId=" + venueId;
				delayTime = 5000;
			}
			console.group("venue=" + venue + " (" + i + ")");
			debugLog(dados);
			console.groupEnd();
			xmlhttpRequest("POST", "https://api.foursquare.com/v2/venues/" + venue + "/" + acao, "flag", dados, i);
			dojo.byId("result" + i).innerHTML = "<img src='img/loading.gif' alt='Enviando dados...'>";

			l++;
			if (l < totalParaSinalizar) {
				sinalizar(delayTime);
			} else {
				debugInfo("Dados enviados!");
			}
		}, delayTime); // wait 0 or 5000 milliseconds (API duplicate bug) to flag
	}

	sinalizar(0);
}

function selecionarTodas(valor) {
	dojo.query("input[name=selecao]").forEach(
		function(inputElem) {
			if (inputElem.disabled != true)
				dijit.byId(inputElem.id).setChecked(valor);
		}
	);
}

function abrirDialogoSelecaoIntervalo() {
	var status = dojo.byId("selectRangeStatus");
	if (status) status.textContent = "";
	dijit.byId("dlg_selectRange").show();
}

function aplicarSelecaoIntervalo(estadoDesejado) {
	var checkboxes = dojo.query("input[name=selecao]");
	var inicio = dijit.byId("selectRangeStart").get("value");
	var fim = dijit.byId("selectRangeEnd").get("value");
	var status = dojo.byId("selectRangeStatus");

	if (!Number.isInteger(inicio) || !Number.isInteger(fim) ||
		inicio < 1 || fim < inicio || fim > checkboxes.length) {
		if (status) {
			status.textContent = "Informe um intervalo inteiro entre 1 e " + checkboxes.length + ", com o inicial antes do final.";
		}
		return;
	}

	var primeiroIndice = inicio - 1;
	var ultimoIndice = fim - 1;
	checkboxes.forEach(function(checkbox) {
		var indice = parseInt(checkbox.value, 10);
		if (indice < primeiroIndice || indice > ultimoIndice) return;

		var widget = dijit.byId(checkbox.id);
		if (widget && !widget.get("disabled")) {
			widget.set("checked", estadoDesejado);
		}
	});

	atualizarItensMenuMais();
	dijit.byId("dlg_selectRange").hide();
}

function carregarListaCategorias() {
	var token = getOauthToken();

	if (!token)
		return handleMissingOauthToken("carregar as categorias");

	debugInfo("Recuperando dados das categorias...");
	xmlhttpRequest("GET", "https://api.foursquare.com/v2/venues/categories" + "?oauth_token=" + token + "&v=" + DATA_VERSIONAMENTO + "&locale=" + encodeURIComponent(fsqObterLocale()), "load", null, null);
}

var STR_PAD_LEFT = 1;
var STR_PAD_RIGHT = 2;
var STR_PAD_BOTH = 3;

function pad(str, len, pad, dir) {
	if (typeof(len) == "undefined") { var len = 0; }
	if (typeof(pad) == "undefined") { var pad = ' '; }
	if (typeof(dir) == "undefined") { var dir = STR_PAD_RIGHT; }
	if (len + 1 >= str.length) {
		switch (dir) {
		case STR_PAD_LEFT:
			str = Array(len + 1 - str.length).join(pad) + str;
			break;
		case STR_PAD_BOTH:
			var right = Math.ceil((padlen = len - str.length) / 2);
			var left = padlen - right;
			str = Array(left + 1).join(pad) + str + Array(right + 1).join(pad);
			break;
		default:
			str = str + Array(len + 1 - str.length).join(pad);
		} // switch
	}
	return str;
}

// ===== GOOGLE MAPS - INTEGRAÇÃO =====

// Callback para integração com o sistema de mapas
window.atualizarPosicaoMarcador = function(index, event) {
	debugLog('📍 Marcador movido:', index, event);

	if (!event || !event.latLng) return;

	const marcador = index + 1;
	const novaPosicao = event.latLng.lat() + ', ' + event.latLng.lng();

	debugInfo('Marcador ' + marcador + ' movido: ' + novaPosicao);

	// Integração com o sistema existente
	try {
		const inputElements = dojo.query("input[name=selecao]");
		if (inputElements[index] && !inputElements[index].disabled) {
			const inputId = dojo.query("input[name=venuell]")[index].id;

			if (inputId === "" ||
				(dijit.byId(inputId) &&
				 dijit.byId(inputId).textbox.value !== novaPosicao &&
				 !dijit.byId(inputId).readOnly &&
				 !dijit.byId(inputId).disabled)) {

				// Atualiza o campo
				if (inputId === "") {
					dojo.query("input[name=venuell]")[index].value = novaPosicao;
				} else {
					dijit.byId(inputId).set("value", novaPosicao);
				}

				// Marca a linha como editada
				debugLog('🔵 Marcando linha ' + (index + 1) + ' como editada após arrastar marcador');
				verificarAlteracao(dojo.query("input[name=venuell]")[index], index);

				// Atualiza CSV
				if (window.csv) {
					const csvIndex = window.csv[0].indexOf("venuell");
					if (csvIndex !== -1) {
						window.csv[parseInt(index) + 1][csvIndex] = novaPosicao;
					}
				}

				// Limpa resultado
				const resultElement = dojo.byId("result" + index);
				if (resultElement) {
					resultElement.innerHTML = "";
				}
			}
		}
	} catch (error) {
		console.error('❌ Erro ao atualizar posição do marcador:', error);
	}
};

function removerNaoSelecionadas(arq, startIndex) {
	var j = startIndex;
	var l = arq.length;
	linhasSelecionadas = [];
	dojo.query("input[name=selecao]:checked").forEach("linhasSelecionadas.push(dijit.byId(item.id).value)");
	for (i = 0; i < l; i++) {
		if (linhasSelecionadas.indexOf(i.toString()) == -1)
			arq.splice(j, 1);
		else
			j++;
	}
	return arq;
}

var dlgGuia;
dojo.addOnLoad(function inicializar() {
	inicializarSelecaoEmIntervalo();

	estadoEdicaoParaRestaurar = obterEstadoEdicaoDaNavegacao();
	if (estadoEdicaoParaRestaurar) {
		modo = estadoEdicaoParaRestaurar.modo;
		json = modo === DADOS_PARCIAIS ? {} : "";
	} else if (localStorage && localStorage.getItem('venues')) {
		json = JSON.parse(localStorage.getItem('venues'));
	}

	/*** Valida OAuth Token via SessionManager moderno ***/
	if (window.sessionManager) {
		// Usa o SessionManager moderno
		window.sessionManager.checkSessionStatus(false).then(isValid => {
			if (!isValid) {
				const tokenFallback = getOauthToken();
				if (tokenFallback) {
					debugLog("⚠️ SessionStatus retornou inválido, mas token válido foi encontrado. Continuando inicialização.");
					initializeApplication();
					return;
				}

				handleMissingOauthToken("inicializar o editor");
				return;
			}
			// Continua com a inicialização normal
			initializeApplication();
		});
	} else {
		// Fallback para verificação legacy com cookie
		debugLog("🔄 Usando validação legacy de token");

		// Verifica se o token existe via cookie
		const legacyToken = getOauthToken();
		if (!legacyToken || legacyToken === "undefined" || legacyToken === "null") {
			console.warn("🔒 Token legacy não encontrado ou inválido");
			handleMissingOauthToken("inicializar o editor");
			return;
		}

		debugLog("✅ Token legacy válido - continuando inicialização");
		// Continua com a inicialização normal
		initializeApplication();
	}

	function initializeApplication() {

	/*** Inicializar Google Maps ***/
	if (document.getElementById('mapa')) {
		const initMap = () => {
			debugLog('🚀 Inicializando o mapa...');
			if (window.googleMaps) {
				window.googleMaps.initialize().then(() => {
					debugInfo("Mapa carregado!");
					// Se já há venues carregadas, posiciona os marcadores imediatamente
					if (window.locais && window.locais.length > 0) {
						atualizarMarcadoresLocais();
						debugInfo("Marcadores posicionados no mapa!");
					}
				}).catch(error => {
					console.error("Falha ao inicializar o mapa:", error);
				});
			} else {
				console.error("Erro crítico: googleMaps não está definido no momento da inicialização.");
			}
		};

		if (window.googleMaps) {
			debugLog('🚀 Google Maps já estava pronto. Inicializando imediatamente.');
			initMap();
		} else {
			// Espera o evento que sinaliza que a API do Google Maps está pronta
			document.addEventListener('google-maps-ready', () => {
				debugLog('🚀 Evento "google-maps-ready" recebido.');
				initMap();
			});
		}
	}

	/*** Autoajusta o tamanho inicial do mapa conforme largura da lista ***/
	// Só define largura inicial se não foi personalizada pelo usuário
	const mapaElement = dojo.byId('mapa');
	if (mapaElement && !mapaElement.style.width) {
		dojo.style("mapa", "width", dojo.byId('listContainer').offsetWidth.toString() + "px");
		debugLog('📏 Largura inicial do mapa definida automaticamente');
	}

	/*** Guia de Estilo ***/
	dlg_guia = new dijit.Dialog({
		title: "Guia de estilo",
		style: "width: 435px"
	});

	/*** Modal de Exportação de URLs ***/
	dlg_export_urls = new dijit.Dialog({
		title: "Exportar URLs",
		style: "width: calc(100vw - 56px); max-width: 560px;"
	});

	/*** Modal de Exportação de URL Direta ***/
	dlg_export_direct_url = new dijit.Dialog({
		title: "Exportar URL Direta",
		style: "width: 500px"
	});

	/*** Modal de Relatório ***/
	dlg_report = new dijit.Dialog({
		title: "Relatório de Edições",
		style: "width: 900px; max-width: 95%;"
	});

	/*** Modal de Exportação CSV ***/
	dlg_export_csv = new dijit.Dialog({
		title: "Exportar CSV",
		style: "width: 700px; max-width: 90%;"
	});

	/*** DropDown do menu Mais ***/
	var menu = new dijit.Menu({
		style: "display: none;"
	});

	/*** Submenu Selecionar ***/
	var subMenu1 = new dijit.Menu({
		style: "display: none;"
	});

	var subMenu1Item1 = new dijit.MenuItem({
		label: "Todas",
		id: "menuItemSelecionarTodas",
		onClick: function() {
			selecionarTodas(true);
		}
	});
	subMenu1.addChild(subMenu1Item1);

	var subMenu1Item2 = new dijit.MenuItem({
		label: "Nenhuma",
		id: "menuItemSelecionarNenhuma",
		onClick: function() {
			selecionarTodas(false);
		}
	});
	subMenu1.addChild(subMenu1Item2);

	subMenu1.addChild(new dijit.MenuSeparator);

	var subMenu1Item3 = new dijit.MenuItem({
		label: "Intervalo",
		id: "menuItemSelecionarIntervalo",
		disabled: dojo.query("input[name=selecao]").length < 3,
		onClick: function() {
			abrirDialogoSelecaoIntervalo();
		}
	});
	subMenu1.addChild(subMenu1Item3);

	var menuItem1 = new dijit.PopupMenuItem({
		label: "Selecionar",
		id: "menuSelecionar",
		popup: subMenu1
	});

	menu.addChild(menuItem1);

	/*** Separador ***/
	menu.addChild(new dijit.MenuSeparator);

	/*** Submenu Editar ***/
	var subMenu2 = new dijit.Menu({
		style: "display: none;"
	});

	var elements;
	var elementName;
	var nomeCampo;
	var options = [];
	var select = dijit.byId("selectEditField");
	var subMenu2Item;
	if (json == "") { // modo == DADOS_COMPLETOS
		subMenu2Item = new dijit.MenuItem({
			label: "Categorias",
			id: "menu2ItemCategories",
			onClick: function() {
				atualizarCategorias([], "", "");
				var linhasSelecionadasCategorias = dojo.query("input[name=selecao]:checked");
				var indiceVenueContexto = linhasSelecionadasCategorias.length
					? parseInt(dijit.byId(linhasSelecionadasCategorias[0].id).value, 10)
					: 0;
				dojo.byId("venueIndex").innerHTML = indiceVenueContexto;
				dijit.byId("dlg_cats").show();
				inicializarBuscaCategorias();
				var categoriaInput = dijit.byId("categorySearchInput");
				if (categoriaInput) categoriaInput.set("value", "");
				if (categorySearchWidget) categorySearchWidget.limpar();
				atualizarStatusBuscaCategoria("", "");

				// Habilita checkbox apenas se houver 2+ venues com dados completos
				var totalComDadosCompletos = contarVenuesComDadosCompletos();
				if (totalComDadosCompletos >= 2) {
					dijit.byId("editAllCheckbox").attr("checked", true);
					dijit.byId("editAllCheckbox").attr("disabled", false);
				} else {
					dijit.byId("editAllCheckbox").attr("checked", false);
					dijit.byId("editAllCheckbox").attr("disabled", true);
				}
				//console.log(this.id + " clicado.");
			}
		});
		subMenu2.addChild(subMenu2Item);

		var subMenu2ItemChains = new dijit.MenuItem({
			label: "Redes",
			id: "menu2ItemChains",
			disabled: !(window.appBootstrap && window.appBootstrap.editChains),
			onClick: function() {
				atualizarRedes([]);
				if (dojo.byId("venueChainIndex")) dojo.byId("venueChainIndex").innerHTML = "0";
				if (dojo.byId("chainsResultsContainer")) {
					dojo.byId("chainsResultsContainer").innerHTML = "";
					dojo.byId("chainsResultsContainer").style.display = "none";
				}
				dijit.byId("dlg_chains").show();
				configurarBuscaReativaRede();
				if (dijit.byId("inputChainSearch")) dijit.byId("inputChainSearch").set("value", "");
				configurarEdicaoMultiplaRedes(true);
			}
		});
		subMenu2.addChild(subMenu2ItemChains);
	}
	if (document.form1.name.type == "hidden")
		columnsStartIndex++;
	//if (document.form1.venuell.type == "hidden")
		//totalInputsHidden++;
	csv[0] = ["venue"];
	if (json == "") // modo == DADOS_COMPLETOS
		csv[0] = csv[0].concat("categoryId");
	elements = document.form1.elements;
	//colunas = elements.length - totalInputsHidden;
	if (subMenu2Item != undefined)
		subMenu2.addChild(new dijit.MenuSeparator);
	for (c = columnsStartIndex; c < elements.length; c++) {
		if (elements[c].type == "text") {
			elementName = elements[c].name;
			nomeCampo = elements[c].getAttribute("data-name-ptbr");
			if (elementName === "hours") {
				csv[0] = csv[0].concat(elementName);
				continue;
			}
			subMenu2Item = new dijit.MenuItem({
				label: nomeCampo,
				id: "menu2Item" + elementName,
				onClick: function() {
					showDialogEditField(this.id.substring(9));
					//console.log(this.id + " clicado.");
				}
			});
			subMenu2.addChild(subMenu2Item);
			options.push({ value: elementName, label: nomeCampo, selected: false });
			csv[0] = csv[0].concat(elementName);
			//console.info(c, elementName, nomeCampo, "adicionado");
		} //else
			//console.info(c, elements[c].name, "ignorado");
	}
	if (window.appBootstrap && window.appBootstrap.editHours) {
		var itensEdicao = subMenu2.getChildren();
		if (!itensEdicao.length || !(itensEdicao[itensEdicao.length - 1] instanceof dijit.MenuSeparator))
			subMenu2.addChild(new dijit.MenuSeparator);
		subMenu2.addChild(new dijit.MenuItem({
			label: "Horas",
			id: "menu2ItemHours",
			onClick: function() { abrirEditorHoras(); }
		}));
	}
	dojo.query("input[name=hours]").forEach(function(input, index) {
		input.addEventListener("input", function() {
			if (csv[index + 1]) verificarAlteracao(input, index);
		});
	});
	// REMOVIDO: primaryCategoryId, addCategoryIds, removeCategoryIds são adicionados por normalizarCsv()
	// para evitar duplicação quando modo == DADOS_COMPLETOS
	select.addOption(options);

	var menuItem2 = new dijit.PopupMenuItem({
		label: "Editar",
		id: "menuEditar",
		iconClass: "editIcon",
		popup: subMenu2
	});

	menu.addChild(menuItem2);

	/*** Submenu Sinalizar ***/
	var subMenu3 = new dijit.Menu({
		style: "display: none;"
	});

	var subMenu3Item1 = new dijit.MenuItem({
		label: "duplicate", // "Duplicadas",
		id: "menuItemSinalizarDuplicate",
		onClick: function() {
			showDialogComment("duplicate", "Duplicada");
		}
	});
	subMenu3.addChild(subMenu3Item1);

	/*** Separador (item) ***/
	subMenu3.addChild(new dijit.MenuSeparator);

	var subMenu3Item2 = new dijit.MenuItem({
		label: "doesnt_exist", // "N&atilde;o existe",
		id: "menuItemSinalizarDoesnt_exist",
		//iconClass: "doesnt_existIcon",
		onClick: function() {
			//dojo.query("input[name=selecao]:checked").forEach("desabilitarLinha(dijit.byId(item.id).value)");
			showDialogComment("doesnt_exist", deCode("N&#227;o existe"));
		}
	});
	subMenu3.addChild(subMenu3Item2);

	var subMenu3Item3 = new dijit.MenuItem({
		label: "event_over", // "J&aacute; terminou",
		id: "menuItemSinalizarEvent_over",
		//iconClass: "event_overIcon",
		onClick: function() {
			showDialogComment("event_over", deCode("J&#225; terminou"));
		}
	});
	subMenu3.addChild(subMenu3Item3);

	var subMenu3Item4 = new dijit.MenuItem({
		label: "inappropriate", // "Inadequada",
		id: "menuItemSinalizarInappropriate",
		//iconClass: "inappropriateIcon",
		onClick: function() {
			showDialogComment("inappropriate", "Inadequada");
		}
	});
	subMenu3.addChild(subMenu3Item4);

	var subMenu3Item5 = new dijit.MenuItem({
		label: "closed", // "Fechada",
		id: "menuItemSinalizarClosed",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("closed", "Fechada");
		}
	});
	subMenu3.addChild(subMenu3Item5);

	/*** Separador (item) ***/
	subMenu3.addChild(new dijit.MenuSeparator);

	var subMenu3Item6 = new dijit.MenuItem({
		label: "home_remove", // "",
		id: "menuItemSinalizarHome_remove",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("home_remove", "");
		}
	});
	subMenu3.addChild(subMenu3Item6);

	var subMenu3Item7 = new dijit.MenuItem({
		label: "home_recategorize", // "",
		id: "menuItemSinalizarHome_recategorize",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("home_recategorize", "");
		}
	});
	subMenu3.addChild(subMenu3Item7);

	/*** Separador (item) ***/
	subMenu3.addChild(new dijit.MenuSeparator);

	var subMenu3Item8 = new dijit.MenuItem({
		label: "public", // "P&uacute;blica",
		id: "menuItemSinalizarPublic",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("public", deCode("P&#250;blica"));
		}
	});
	subMenu3.addChild(subMenu3Item8);

	var subMenu3Item9 = new dijit.MenuItem({
		label: "private", // "Particular",
		id: "menuItemSinalizarPrivate",
		//iconClass: "privateIcon",
		onClick: function() {
			showDialogComment("private", "Particular");
		}
	});
	subMenu3.addChild(subMenu3Item9);

	/*** Separador (item) ***/
	subMenu3.addChild(new dijit.MenuSeparator);

	var subMenu3Item10 = new dijit.MenuItem({
		label: "not_closed", // "Reaberta",
		id: "menuItemSinalizarNot_closed",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("not_closed", "Reaberta");
		}
	});
	subMenu3.addChild(subMenu3Item10);

	var subMenu3Item11 = new dijit.MenuItem({
		label: "un_delete", // "",
		id: "menuItemSinalizarUn_delete",
		//iconClass: "closedIcon",
		onClick: function() {
			showDialogComment("un_delete", "");
		}
	});
	subMenu3.addChild(subMenu3Item11);

	var menuItem3 = new dijit.PopupMenuItem({
		label: "Sinalizar",
		id: "menuSinalizar",
		iconClass: "flagIcon",
		disabled: true,
		popup: subMenu3
	});
	menu.addChild(menuItem3);

	/*** Separador (Submenu) ***/
	menu.addChild(new dijit.MenuSeparator);

	/*** Submenu Exportar ***/
	var subMenu4 = new dijit.Menu({
		style: "display: none;"
	});

	var subMenu4Item1 = new dijit.MenuItem({
		label: "Arquivo CSV",
		id: "menuItemExportarCSV",
		onClick: function() {
			showDialogExportCsv();
		}
	});
	subMenu4.addChild(subMenu4Item1);

	var subMenu4Item2 = new dijit.MenuItem({
		label: "Arquivo TXT",
		id: "menuItemExportarTXT",
		onClick: function() {
			showDialogExportUrls();
		}
	});
	subMenu4.addChild(subMenu4Item2);

	/**
	 * Menu item for exporting venue data as a direct URL.
	 *
	 * Creates a Dijit MenuItem that, when clicked, generates a URL containing venue IDs
	 * extracted from a text array. The venue IDs are obtained by:
	 * 1. Creating a copy of the 'txt' array
	 * 2. Extracting the last segment after the last "/" from each item
	 * 3. Trimming each ID to 24 characters maximum
	 * 4. If there are selected items (totalSelecionadas > 0), filtering out non-selected venues
	 * 5. Opening a new window with a data URL containing the venue IDs as a comma-separated list
	 *
	 * The generated URL format is:
	 * https://4sq.eliotools.site/load.php?venues=[venue_id1,venue_id2,...]
	 *
	 * @type {dijit.MenuItem}
	 * @property {string} label - Display text "URL direta" (Direct URL)
	 * @property {string} id - MenuItem identifier "menuItemExportarURL"
	 * @property {Function} onClick - Handler that processes and exports venue data as URL
	 */
	var subMenu4Item3 = new dijit.MenuItem({
		label: "URL direta",
		id: "menuItemExportarURL",
		onClick: function() {
			showDialogExportDirectUrl();
		}
	});
	subMenu4.addChild(subMenu4Item3);

	subMenu4.addChild(new dijit.MenuSeparator);

	var subMenu4Item4 = new dijit.MenuItem({
		label: "Relat&oacute;rio",
		id: "menuItemExportarRelatorio",
		disabled: true,
		onClick: function() {
			showDialogReport();
		}
	});
	subMenu4.addChild(subMenu4Item4);

	var menuItem4 = new dijit.PopupMenuItem({
		label: "Exportar",
		id: "menuExportar",
		iconClass: "exportIcon",
		popup: subMenu4
	});
	menu.addChild(menuItem4);

	/*** Menu Mais ***/
	var button = new dijit.form.DropDownButton({
		label: "Mais",
		name: "menuButton",
		dropDown: menu,
		id: "progButton"
	});
	dojo.byId("dropdownButtonContainer").appendChild(button.domNode);

	if (localStorage && localStorage.getItem('txt'))
		txt = localStorage.getItem("txt").split(',');
	carregarDadosVenues();
	} // Fecha initializeApplication()
});

function deCode(str) {
	var convertstr;
	convertstr = str.replace(/\&\#(\d+)\;/g, function(p1, p2) {
		return String.fromCharCode(p2)
	});
	return convertstr;
}

var recargaSolicitadaPorAtalho = false;
window.addEventListener("keydown", function(event) {
	if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")) {
		recargaSolicitadaPorAtalho = true;
		window.setTimeout(function() {
			recargaSolicitadaPorAtalho = false;
		}, 1000);
	}
});

window.addEventListener("beforeunload", function(event) {
	if (linhasEditadas.length === 0 || recargaSolicitadaPorAtalho) return;

	var mensagem = deCode("As altera&#231;&#245;es ser&#227;o perdidas se voc&#234; sair desta p&#225;gina sem clicar no bot&#227;o Salvar.");
	event.preventDefault();
	event.returnValue = mensagem;
	return mensagem;
});

function showDialogGuia() {
	// set the content of the dialog:
	dlg_guia.attr("content", "<ul style='width: 415px; padding-left: 18px; margin-top: -10px'><li><p>Use sempre a ortografia, acentua&ccedil;&atilde;o e as letras mai&uacute;sculas e min&uacute;sculas corretas.</p></li><li><p>Em redes ou franquias, n&atilde;o &eacute; preciso adicionar um sufixo de local. Portanto, pode deixar &quot;Subway&quot; ou &quot;Lojas Americanas&quot; (em vez de &quot;Subway - Ponta Verde&quot; ou &quot;Lojas Americanas - Iguatemi&quot;).</p></li><li><p>Os nomes dos locais devem respeitar a grafia original da marca sem abrevia&ccedil;&otilde;es (principalmente nomes de empresas).</p></li><li><p>Sempre use abrevia&ccedil;&otilde;es nos endere&ccedil;os: &quot;Av.&quot; em vez de &quot;Avenida&quot;, &quot;R.&quot; em vez de &quot;Rua&quot;, etc., observando as <a href='http://www.buscacep.correios.com.br' target='_blank'>diretrizes postais locais</a>.</p></li><li><p>O preenchimento da Rua transversal &eacute; opcional no Brasil.</p></li><li>Na Rua transversal tamb&eacute;m podem ser inclu&iacute;dos:<ul style='padding-left: 18px; margin-top: 4px'><li>Complemento, ponto de refer&ecirc;ncia ou via de acesso (quando relevante)</li><li>Bloco, piso, loja ou setor (para sublocais)</li><li>Regi&atilde;o Administrativa (RA) considerada bairro do Distrito Federal</li></ul></li><li><p>Os nomes de Estados devem ser abreviados: &quot;RJ&quot; em vez de &quot;Rio de Janeiro&quot;.</p></li><li><p>Em caso de d&uacute;vida sobre a cria&ccedil;&atilde;o e edi&ccedil;&atilde;o de locais no Foursquare&reg;, consulte as <a href='https://app.foursquare.com/info/houserules' target='_blank'>regras da casa</a> e as <a href='https://support.foursquare.com/hc/en-us/sections/21181966510620-General-Swarm-Q-A' target='_blank'>perguntas frequentes sobre o Swarm</a>.</p></li></ul>");
	dlg_guia.show();
	dlg_guia.attr("style", "width: 455px;");
}

function obterTituloModalComentario(caller) {
	if (caller == "saveButton") {
		var qtdSalvar = linhasEditadas.length;
		return "Salvar alterações em " + qtdSalvar + (qtdSalvar == 1 ? " local" : " locais");
	}
	var qtdSelecionadas = dojo.query("input[name=selecao]:checked").length;
	if (caller == "duplicate") {
		var qtdDuplicadas = Math.max(qtdSelecionadas - 1, 0);
		return "Sinalizar local com " + qtdDuplicadas + (qtdDuplicadas == 1 ? " duplicada" : " duplicadas");
	}
	return "Sinalizar " + qtdSelecionadas + (qtdSelecionadas == 1 ? " local" : " locais") + " como \"" + caller + "\"";
}

function sincronizarAlteracoesPendentes() {
	for (var i = 0; i < document.forms.length; i++) {
		var elementos = document.forms[i].elements;
		for (var j = 0; j < elementos.length; j++) {
			var campo = elementos[j];
			if ((campo.type !== "text" && campo.tagName !== "TEXTAREA") ||
				csv[0].indexOf(campo.name) === -1)
				continue;
			verificarAlteracao(campo, i);
		}
	}
}

function normalizarRedeSocial(valor, rede) {
	var v = (valor == null ? "" : String(valor)).trim();
	var dominios = {
		facebook: /^(?:www\.|m\.|mbasic\.|web\.)?(?:facebook\.com|fb\.com)(?:[/?#]|$)/i,
		twitter: /^(?:www\.|m\.|mobile\.)?(?:twitter\.com|x\.com)(?:[/?#]|$)/i,
		instagram: /^(?:www\.|m\.)?instagram\.com(?:[/?#]|$)/i
	};
	if (dominios[rede]) {
		v = v.replace(/^(?:https?:)?\/\//i, "").replace(dominios[rede], "");
	}
	v = v.replace(/^@+/, "").replace(/[/?#].*$/, "");
	return v.trim();
}

function obterFacebookDaVenue(contact) {
	if (!contact) return "";
	return contact.facebookUsername || contact.facebook || "";
}

function showDialogComment(caller, comment) {
	for (i = 0; i < document.forms.length; i++)
		dojo.byId("result" + i).innerHTML = "";
	if (caller == "saveButton")
		sincronizarAlteracoesPendentes();
	if (((caller == "saveButton") && (linhasEditadas.length > 0)) || (caller != "saveButton")) {
		dijit.byId('dlg_comment').set("title", obterTituloModalComentario(caller));
		dijit.byId('dlg_comment').show();
		if (typeof(comment) == "undefined")
			var comment = "";
		if ((dijit.byId("textareaComment").value) == "")
			dijit.byId("textareaComment").attr("value", comment);
	}
	actionButton = caller;
}

function showDialogEditField(field) {
	dijit.byId("selectEditField").attr("value", field);
	atualizarValorEdicaoMultipla(field);
	atualizarStatusEdicaoMultipla("");
	dijit.byId('dlg_editField').show();
}

function obterAlvosEdicaoMultipla(campo) {
	var checkboxes = dojo.query("input[name=selecao]");
	var campos = dojo.query("input[name=" + campo + "]");
	var haSelecionadas = dojo.query("input[name=selecao]:checked").length > 0;
	var alvos = [];

	for (var i = 0; i < document.forms.length; i++) {
		var checkbox = checkboxes[i];
		if (!checkbox || checkbox.disabled || (haSelecionadas && !checkbox.checked)) continue;

		var input = campos[i];
		if (!input) continue;

		var widget = dijit.getEnclosingWidget(input);
		if (!widget || widget.readOnly || widget.disabled) continue;
		alvos.push({ index: i, widget: widget });
	}

	return { alvos: alvos, haSelecionadas: haSelecionadas };
}

function atualizarValorEdicaoMultipla(campo) {
	var inputValor = dijit.byId("inputEditField");
	var selectCampo = dijit.byId("selectEditField");
	if (!inputValor || !selectCampo) return;

	var estado = obterAlvosEdicaoMultipla(campo);
	var valorComum = "";
	var valoresIguais = estado.alvos.length > 0;

	if (valoresIguais) {
		valorComum = estado.alvos[0].widget.textbox.value;
		for (var i = 1; i < estado.alvos.length; i++) {
			if (estado.alvos[i].widget.textbox.value !== valorComum) {
				valoresIguais = false;
				break;
			}
		}
	}

	inputValor.set("value", valoresIguais ? valorComum : "");
	inputValor.set("placeHolder", selectCampo.get("displayedValue"));
}

function atualizarStatusEdicaoMultipla(mensagem, status) {
	var statusNode = dojo.byId("editFieldStatus");
	if (!statusNode) return;
	statusNode.textContent = mensagem || "";
	statusNode.className = "bulk-edit-status" + (status ? " is-" + status : "");
}

/**
 * Exibe modal de exportação de URLs dos locais carregados
 * Permite escolher entre 3 formatos:
 * - URL Canônica (compartilhável)
 * - URL Padrão (curta, sempre disponível)
 * - Somente IDs (apenas os IDs de 24 caracteres)
 */
function showDialogExportUrls() {
	var indicesSelecionados = [];
	if (totalSelecionadas > 0) {
		// Se há seleção, considera apenas os selecionados
		for (var i = 0; i < document.forms.length; i++) {
			if (document.forms[i]["selecao"].checked) {
				indicesSelecionados.push(i);
			}
		}
	} else {
		// Se não há seleção, considera todos
		for (var i = 0; i < document.forms.length; i++) {
			indicesSelecionados.push(i);
		}
	}

	// Formatos disponíveis
	var FORMATO_CANONICA = 'canonica';
	var FORMATO_PADRAO = 'padrao';
	var FORMATO_IDS = 'ids';

	var formatoAtual = FORMATO_CANONICA;

	function obterIdsSelecionados() {
		return indicesSelecionados.map(function(i) {
			var campoVenue = document.forms[i] && document.forms[i].elements['venue'];
			return campoVenue ? campoVenue.value : '';
		}).filter(function(venueId) {
			return /^[a-f0-9]{24}$/i.test(venueId);
		});
	}

	/**
	 * Gera lista de URLs no formato escolhido
	 * @param {string} formato - 'canonica', 'padrao' ou 'ids'
	 * @returns {string} Lista formatada
	 */
	function gerarListaUrls(formato) {
		var lista = [];

		switch(formato) {
			case FORMATO_CANONICA:
				lista = obterIdsSelecionados().map(function(venueId) {
					return 'https://app.foursquare.com/share/venue/' + venueId;
				});
				break;

			case FORMATO_PADRAO:
				lista = obterIdsSelecionados().map(function(venueId) {
					return 'https://app.foursquare.com/v/' + venueId;
				});
				break;

			case FORMATO_IDS:
				lista = obterIdsSelecionados();
				break;
		}

		return lista.join('\n');
	}

	// Gera lista inicial
	var urlList = gerarListaUrls(formatoAtual);

	// Destroi widgets anteriores para evitar erros do Dojo
	if (dijit.byId('btnSaveUrls')) dijit.byId('btnSaveUrls').destroy();
	if (dijit.byId('btnCopyUrls')) dijit.byId('btnCopyUrls').destroy();
	if (dijit.byId('btnCancelUrls')) dijit.byId('btnCancelUrls').destroy();
	if (dijit.byId('tooltipCanonicaDisabled')) dijit.byId('tooltipCanonicaDisabled').destroy();

	// Contador de locais
	var numLocais = indicesSelecionados.length;
	var textoLocais = numLocais === 1 ? '1 local' : numLocais + ' locais';

	// Cria o conteúdo da modal
	var dialogContent = '<div style="padding: 10px;">' +
		'<p style="margin-top: 0;"><strong>Escolha o formato de exportação:</strong></p>' +
		'<div style="margin: 4px 0 8px 0;">' +
			'<div style="margin: 3px 0;">' +
				'<input type="radio" name="formatoExport" id="radioCanonica" value="' + FORMATO_CANONICA + '" ' +
					(formatoAtual === FORMATO_CANONICA ? 'checked' : '') + '> ' +
				'<label for="radioCanonica">' +
					'URL Canônica (compartilhável)' +
				'</label>' +
			'</div>' +
			'<div style="margin: 3px 0;">' +
				'<input type="radio" name="formatoExport" id="radioPadrao" value="' + FORMATO_PADRAO + '" ' +
					(formatoAtual === FORMATO_PADRAO ? 'checked' : '') + '> ' +
				'<label for="radioPadrao">URL Padrão (curta)</label>' +
			'</div>' +
			'<div style="margin: 3px 0;">' +
				'<input type="radio" name="formatoExport" id="radioIds" value="' + FORMATO_IDS + '"> ' +
				'<label for="radioIds">Somente IDs (24 caracteres)</label>' +
			'</div>' +
		'</div>' +
		'<p style="margin-bottom: 5px;">Lista de URLs dos ' + textoLocais + (totalSelecionadas > 0 ? ' selecionados' : '') + ':</p>' +
		'<textarea id="exportUrlsTextarea" readonly style="width: 100%; height: 240px; max-height: calc(100vh - 300px); min-height: 32px; font-family: monospace; font-size: 12px; padding: 8px; box-sizing: border-box; resize: vertical;">' + urlList + '</textarea>' +
		'<div style="text-align: right; margin-top: 10px;">' +
		'<button id="btnSaveUrls" dojoType="dijit.form.Button">Salvar</button>' +
		'<button id="btnCopyUrls" dojoType="dijit.form.Button">Copiar</button>' +
		'<button id="btnCancelUrls" dojoType="dijit.form.Button">Cancelar</button>' +
		'</div>' +
		'</div>';

	dlg_export_urls.attr("content", dialogContent);
	dlg_export_urls.show();

	// Aguarda renderização do Dojo e conecta eventos
	setTimeout(function() {
		// Event listener para mudança de formato
		function atualizarFormatoExport() {
			var radioCanonica = dojo.byId("radioCanonica");
			var radioPadrao = dojo.byId("radioPadrao");
			var radioIds = dojo.byId("radioIds");

			if (radioCanonica && radioCanonica.checked) {
				formatoAtual = FORMATO_CANONICA;
			} else if (radioPadrao && radioPadrao.checked) {
				formatoAtual = FORMATO_PADRAO;
			} else if (radioIds && radioIds.checked) {
				formatoAtual = FORMATO_IDS;
			}

			// Atualiza textarea com novo formato
			var textarea = dojo.byId("exportUrlsTextarea");
			if (textarea) {
				urlList = gerarListaUrls(formatoAtual);
				textarea.value = urlList;
			}
		}

		// Conecta eventos de mudança nos radioboxes
		if (dojo.byId("radioCanonica")) {
			dojo.connect(dojo.byId("radioCanonica"), "onchange", atualizarFormatoExport);
		}
		if (dojo.byId("radioPadrao")) {
			dojo.connect(dojo.byId("radioPadrao"), "onchange", atualizarFormatoExport);
		}
		if (dojo.byId("radioIds")) {
			dojo.connect(dojo.byId("radioIds"), "onchange", atualizarFormatoExport);
		}

		// Event listeners para botões
		dojo.connect(dijit.byId("btnSaveUrls"), "onClick", function() {
			// Pega conteúdo atualizado do textarea
			var textoAtual = dojo.byId("exportUrlsTextarea").value;
			var blob = new Blob([textoAtual], {type: 'text/plain;charset=utf-8'});
			var link = document.createElement('a');
			link.href = window.URL.createObjectURL(blob);

			// Nome do arquivo baseado no formato
			var sufixo = '';
			if (formatoAtual === FORMATO_CANONICA) {
				sufixo = '_canonical';
			} else if (formatoAtual === FORMATO_IDS) {
				sufixo = '_ids';
			}

			link.download = 'venues_urls' + sufixo + '_' + new Date().getTime() + '.txt';
			link.click();
			window.URL.revokeObjectURL(link.href);
			debugInfo('📁 Arquivo exportado com sucesso!');

			// Fecha a modal após salvar
			dlg_export_urls.hide();
		});

		dojo.connect(dijit.byId("btnCopyUrls"), "onClick", function() {
			var textarea = document.getElementById('exportUrlsTextarea');
			textarea.select();
			document.execCommand('copy');
			debugInfo('📋 URLs copiadas para o clipboard!');

			// Fecha a modal após copiar
			dlg_export_urls.hide();
		});

		dojo.connect(dijit.byId("btnCancelUrls"), "onClick", function() {
			dlg_export_urls.hide();
		});
	}, 100);
}

/**
 * Exibe modal com URL direta para carregar locais via load.php
 * URL pode incluir todos os locais ou apenas os selecionados
 * Detecta automaticamente ambiente (localhost vs produção)
 */
function showDialogExportDirectUrl() {
	var basePath = window.location.pathname.replace(/\/[^/]*$/, '');
	var baseUrl = window.location.origin + basePath;

	// Extrai IDs dos venues
	var arq = txt.slice(0);
	for (var i = 0; i < arq.length; i++) {
		arq[i] = arq[i].split("/").pop().slice(0, 24);
	}
	if (totalSelecionadas > 0)
		arq = removerNaoSelecionadas(arq, 0);

	// Gera a URL direta
	var directUrl = baseUrl + '/load.php?venues=' + arq.toString();

	// Destroi widgets anteriores para evitar erros do Dojo
	if (dijit.byId('btnCopyDirectUrl')) dijit.byId('btnCopyDirectUrl').destroy();
	if (dijit.byId('btnCancelDirectUrl')) dijit.byId('btnCancelDirectUrl').destroy();

	// Cria o conteúdo da modal
	var dialogContent = '<div style="padding: 10px;">' +
		'<p style="margin-top: 0;">URL direta para carregar ' + (totalSelecionadas > 0 ? 'os locais selecionados' : 'todos os locais') + ':</p>' +
		'<textarea id="exportDirectUrlTextarea" readonly style="width: 100%; height: 120px; font-family: monospace; font-size: 12px; padding: 8px; box-sizing: border-box; resize: vertical; word-wrap: break-word;">' + directUrl + '</textarea>' +
		'<div style="text-align: right; margin-top: 10px;">' +
		'<button id="btnCopyDirectUrl" dojoType="dijit.form.Button">Copiar</button>' +
		'<button id="btnCancelDirectUrl" dojoType="dijit.form.Button">Cancelar</button>' +
		'</div>' +
		'</div>';

	dlg_export_direct_url.attr("content", dialogContent);
	dlg_export_direct_url.show();

	// Aguarda renderização do Dojo e conecta eventos
	setTimeout(function() {
		dojo.connect(dijit.byId("btnCopyDirectUrl"), "onClick", function() {
			var textarea = document.getElementById('exportDirectUrlTextarea');
			textarea.select();
			document.execCommand('copy');
			debugInfo('📋 URL direta copiada para o clipboard!');

			// Fecha a modal após copiar
			dlg_export_direct_url.hide();
		});

		dojo.connect(dijit.byId("btnCancelDirectUrl"), "onClick", function() {
			dlg_export_direct_url.hide();
		});
	}, 100);
}

/**
 * Função utilitária para criar tabela HTML estilizada
 * @param {Array} headers - Array de strings com os cabeçalhos das colunas
 * @param {Array} rows - Array de arrays com os dados das linhas
 * @param {string} tableId - ID único para a tabela
 * @returns {string} HTML da tabela formatada
 */
function createHtmlTable(headers, rows, tableId) {
	var tableHtml = '<table id="' + tableId + '" style="width: 100%; border-collapse: collapse; font-size: 12px; font-family: monospace;">' +
		'<thead>' +
		'<tr style="background-color: #f0f0f0; border-bottom: 2px solid #333;">';

	// Adiciona cabeçalhos
	for (var i = 0; i < headers.length; i++) {
		tableHtml += '<th style="padding: 8px; text-align: left; border: 1px solid #ddd;">' + headers[i] + '</th>';
	}

	tableHtml += '</tr></thead><tbody>';

	// Adiciona linhas de dados
	for (var i = 0; i < rows.length; i++) {
		tableHtml += '<tr style="border-bottom: 1px solid #ddd;">';
		for (var j = 0; j < rows[i].length; j++) {
			var cellValue = rows[i][j] || '';
			tableHtml += '<td style="padding: 8px; border: 1px solid #ddd;">' + cellValue + '</td>';
		}
		tableHtml += '</tr>';
	}

	tableHtml += '</tbody></table>';
	return tableHtml;
}

/**
 * Exibe modal com pré-visualização e opção de exportar dados em formato CSV
 * Permite exportar todos os locais ou apenas os selecionados
 * CSV usa separador ponto-e-vírgula (;) e inclui cabeçalhos
 */
function showDialogExportCsv() {
	// Prepara dados CSV
	var arq = [];
	var j = 0;
	for (var i = 0; i < csv.length; i++) {
		if (csv[i] != undefined)
			arq[j++] = csv[i].slice(0); // Copia o array
	}
	if (totalSelecionadas > 0)
		arq = removerNaoSelecionadas(arq, 1);

	if (arq.length === 0) {
		notificarEdicao("Nenhum dado para exportar.", "info");
		return;
	}

	// Destroi widgets anteriores para evitar erros do Dojo
	if (dijit.byId('btnSaveCsv')) dijit.byId('btnSaveCsv').destroy();
	if (dijit.byId('btnCancelCsv')) dijit.byId('btnCancelCsv').destroy();

	// Primeira linha são os cabeçalhos
	var headers = arq[0].map(function(header) {
		return header.replace(/"/g, ''); // Remove aspas dos cabeçalhos
	});

	// Restante são os dados
	var rows = [];
	for (var i = 1; i < arq.length; i++) {
		var row = arq[i].map(function(cell) {
			return cell.replace(/"/g, ''); // Remove aspas dos dados
		});
		rows.push(row);
	}

	// Cria a tabela HTML
	var tableHtml = createHtmlTable(headers, rows, 'csvPreviewTable');

	var dialogContent = '<div style="padding: 10px;">' +
		'<p style="margin-top: 0;">Pré-visualização do CSV' + (totalSelecionadas > 0 ? ' (apenas selecionados)' : '') + ':</p>' +
		'<div style="overflow-x: auto; max-height: 400px; overflow-y: auto; border: 1px solid #ddd;">' +
		tableHtml +
		'</div>' +
		'<div style="text-align: right; margin-top: 15px;">' +
		'<button id="btnSaveCsv" dojoType="dijit.form.Button">Salvar</button>' +
		'<button id="btnCancelCsv" dojoType="dijit.form.Button">Cancelar</button>' +
		'</div>' +
		'</div>';

	dlg_export_csv.attr("content", dialogContent);
	dlg_export_csv.show();

	// Aguarda renderização do Dojo e conecta eventos
	setTimeout(function() {
		dojo.connect(dijit.byId("btnSaveCsv"), "onClick", function() {
			// Gera o conteúdo CSV com separador de ponto-e-vírgula
			var csvContent = [];
			for (var i = 0; i < arq.length; i++) {
				csvContent.push(arq[i].join(";"));
			}

			var blob = new Blob([csvContent.join("\r\n")], {type: 'text/csv;charset=utf-8'});
			var link = document.createElement('a');
			link.href = window.URL.createObjectURL(blob);
			link.download = 'venues_export.csv';
			link.click();
			window.URL.revokeObjectURL(link.href);
			debugInfo('📁 Arquivo CSV exportado com sucesso!');

			// Fecha a modal após salvar
			dlg_export_csv.hide();
		});

		dojo.connect(dijit.byId("btnCancelCsv"), "onClick", function() {
			dlg_export_csv.hide();
		});
	}, 100);
}

/**
 * Exibe modal com relatório detalhado de edições realizadas
 * Inclui nome do local, ação, data/hora, ID e opcionalmente categorias e comentários
 * Permite salvar relatório em formato texto tabulado (.txt)
 */
function showDialogReport() {
	var COL_NAME = 0;
	var COL_ACTION = 1;
	var COL_DATETIME = 2;
	var COL_ID = 3;
	var COL_CATEGORIES = 4;
	var COL_COMMENTS = 5;
	var COL_CHAINS = 6;

	// Destroi widgets anteriores para evitar erros do Dojo
	if (dijit.byId('btnSaveReport')) dijit.byId('btnSaveReport').destroy();
	if (dijit.byId('btnCancelReport')) dijit.byId('btnCancelReport').destroy();

	// Verifica quais colunas devem ser exibidas
	var hasCategories = (json == "");
	var hasChains = !!(window.appBootstrap && window.appBootstrap.editChains);
	var hasComments = false;

	for (var i = 0; i < relatorio.length; i++) {
		if (relatorio[i][COL_NAME] == undefined)
			relatorio[i][COL_NAME] = "";
		if (relatorio[i][COL_CATEGORIES] == undefined)
			relatorio[i][COL_CATEGORIES] = "";
		if (relatorio[i][COL_CHAINS] == undefined)
			relatorio[i][COL_CHAINS] = "";
		if (relatorio[i][COL_COMMENTS] && relatorio[i][COL_COMMENTS].length > 0)
			hasComments = true;
	}

	// Prepara cabeçalhos
	var headers = ['Nome', 'Ação', 'Data', 'Hora', 'ID'];
	if (hasCategories)
		headers.push('Categorias');
	if (hasChains)
		headers.push('Redes');
	if (hasComments)
		headers.push('Comentários');

	// Prepara dados
	var rows = [];
	for (var i = 0; i < relatorio.length; i++) {
		var dateTime = relatorio[i][COL_DATETIME].split(' ');
		var date = dateTime[0] || '';
		var time = dateTime[1] || '';

		var row = [
			relatorio[i][COL_NAME] || '',
			relatorio[i][COL_ACTION],
			date,
			time,
			relatorio[i][COL_ID]
		];

		if (hasCategories)
			row.push(relatorio[i][COL_CATEGORIES] || '');
		if (hasChains)
			row.push(relatorio[i][COL_CHAINS] || '');
		if (hasComments) {
			var comment = relatorio[i][COL_COMMENTS] ? relatorio[i][COL_COMMENTS].replace(/(\r\n|\n|\r)/gm, " ").replace(/\s+/g, " ") : '';
			row.push(comment);
		}

		rows.push(row);
	}

	// Cria a tabela usando a função utilitária
	var tableHtml = createHtmlTable(headers, rows, 'reportTable');

	var dialogContent = '<div style="padding: 10px; overflow-x: auto;">' +
		tableHtml +
		'<div style="text-align: right; margin-top: 15px;">' +
		'<button id="btnSaveReport" dojoType="dijit.form.Button">Salvar</button>' +
		'<button id="btnCancelReport" dojoType="dijit.form.Button">Cancelar</button>' +
		'</div>' +
		'</div>';

	dlg_report.attr("content", dialogContent);
	dlg_report.show();

	// Aguarda renderização do Dojo e conecta eventos
	setTimeout(function() {
		dojo.connect(dijit.byId("btnSaveReport"), "onClick", function() {
			// Gera conteúdo em texto simples para download
			var textContent = 'Nome\tAção\tData\tHora\tID';
			if (hasCategories) textContent += '\tCategorias';
			if (hasChains) textContent += '\tRedes';
			if (hasComments) textContent += '\tComentários';
			textContent += '\n';

			for (var i = 0; i < relatorio.length; i++) {
				var dateTime = relatorio[i][COL_DATETIME].split(' ');
				var date = dateTime[0] || '';
				var time = dateTime[1] || '';

				textContent += (relatorio[i][COL_NAME] || '') + '\t' +
					relatorio[i][COL_ACTION] + '\t' +
					date + '\t' +
					time + '\t' +
					relatorio[i][COL_ID];

				if (hasCategories)
					textContent += '\t' + (relatorio[i][COL_CATEGORIES] || '');
				if (hasChains)
					textContent += '\t' + (relatorio[i][COL_CHAINS] || '');
				if (hasComments) {
					var comment = relatorio[i][COL_COMMENTS] ? relatorio[i][COL_COMMENTS].replace(/(\r\n|\n|\r)/gm, " ").replace(/\s+/g, " ") : '';
					textContent += '\t' + comment;
				}

				textContent += '\n';
			}

			var blob = new Blob([textContent], {type: 'text/plain;charset=utf-8'});
			var link = document.createElement('a');
			link.href = window.URL.createObjectURL(blob);
			link.download = 'relatorio_edicoes.txt';
			link.click();
			window.URL.revokeObjectURL(link.href);
			debugInfo('📁 Relatório exportado com sucesso!');

			// Fecha a modal após salvar
			dlg_report.hide();
		});

		dojo.connect(dijit.byId("btnCancelReport"), "onClick", function() {
			dlg_report.hide();
		});
	}, 100);
}

/**
 * Implementa navegação vertical com teclas UP/DOWN nos campos de input
 * Simula comportamento de planilha: DOWN vai para o mesmo campo na linha abaixo
 * Pula automaticamente campos desabilitados
 */
function setupVerticalNavigation() {
	const listContainer = dojo.byId("listContainer");
	if (!listContainer) return;

	/**
	 * Procura recursivamente o próximo campo habilitado na direção especificada
	 * @param {string} fieldName - Nome do campo a procurar
	 * @param {number} startIndex - Índice da linha inicial
	 * @param {number} direction - Direção da busca (1 para baixo, -1 para cima)
	 * @returns {HTMLElement|null} Próximo input habilitado ou null se não encontrar
	 */
	function findNextEnabledInput(fieldName, startIndex, direction) {
		const maxAttempts = 100; // Limite de segurança para evitar loops infinitos
		let attempts = 0;
		let currentIndex = startIndex + direction;

		while (attempts < maxAttempts) {
			const targetRow = dojo.byId("linha" + currentIndex);

			// Se não existe mais linha nesta direção, retorna null
			if (!targetRow) {
				return null;
			}

			// Procura o input com o mesmo name na linha
			const targetInput = dojo.query("input[name='" + fieldName + "'][type='text']", targetRow)[0];

			// Se encontrou o input e ele está habilitado, retorna
			if (targetInput && !targetInput.disabled) {
				return targetInput;
			}

			// Se o input está desabilitado, continua procurando na mesma direção
			currentIndex += direction;
			attempts++;
		}

		return null;
	}

	// Busca todos os inputs dentro das linhas (exceto hidden)
	dojo.query("section.row input[type='text']", listContainer).forEach(function(input) {
		// Conecta evento keydown no elemento DOM nativo
		dojo.connect(input, "keydown", function(e) {
			// Apenas processa se for UP_ARROW ou DOWN_ARROW
			if (e.keyCode !== dojo.keys.UP_ARROW && e.keyCode !== dojo.keys.DOWN_ARROW) {
				return;
			}

			// Previne o comportamento padrão (mover cursor dentro do input)
			dojo.stopEvent(e);

			// Identifica o campo atual
			const fieldName = input.name;

			// Encontra a linha (section) pai navegando pelo DOM
			let currentRow = input.parentNode;
			while (currentRow && currentRow.tagName !== 'SECTION') {
				currentRow = currentRow.parentNode;
			}
			if (!currentRow || !currentRow.id) return;

			// Extrai o índice da linha atual do ID (formato: "linha0", "linha1", etc)
			const currentIndex = parseInt(currentRow.id.replace("linha", ""), 10);

			// Determina a direção da navegação (1 = DOWN, -1 = UP)
			const direction = (e.keyCode === dojo.keys.DOWN_ARROW) ? 1 : -1;

			// Procura o próximo campo habilitado recursivamente
			const targetInput = findNextEnabledInput(fieldName, currentIndex, direction);

			if (targetInput) {
				// Move o foco para o campo de destino
				setTimeout(function() {
					targetInput.focus();
					targetInput.select();
				}, 10);
			}
		});
	});

	debugLog('⌨️ Navegação vertical (UP/DOWN arrows) ativada nos campos (pula desabilitados)');
}

function verificarAlteracao(textbox, i) {
	if (textbox.name == "parentId") {
		var textoParent = String(textbox.value || "").trim();
		var idParent = fsqExtrairIdLocal(textoParent);
		var originalParent = csv[i + 1][csv[0].indexOf("parentId")];
		originalParent = typeof originalParent === "string" ? originalParent.replace(/^"|"$/g, "") : (originalParent || "");
		// Texto livre (busca) sem seleção não é um ID: restaura o valor anterior
		var novoParent = textoParent === "" ? "" : (/^[0-9a-f]{24}$/i.test(textoParent) ? textoParent : idParent);
		if (novoParent !== textoParent) {
			if (!novoParent && textoParent !== "") novoParent = originalParent;
			if (typeof textbox.set === "function") textbox.set("value", novoParent, false);
			else textbox.value = novoParent;
		}
	}
	if (textbox.name == "facebook" || textbox.name == "twitter" || textbox.name == "instagram") {
		var usuarioLimpo = normalizarRedeSocial(textbox.value, textbox.name);
		if (usuarioLimpo !== textbox.value) {
			if (typeof textbox.set === "function") textbox.set("value", usuarioLimpo, false);
			else textbox.value = usuarioLimpo;
		}
	}
	var index = csv[0].indexOf(textbox.name);
	// Obtém o valor original, removendo aspas se existirem
	var valorOriginal = csv[i + 1][index];
	if (typeof valorOriginal === 'string') {
		// Remove aspas do início e fim se existirem
		if (valorOriginal.startsWith('"') && valorOriginal.endsWith('"')) {
			valorOriginal = valorOriginal.slice(1, -1);
		}
		if (textbox.name === "hours") valorOriginal = valorOriginal.replace(/""/g, '"');
	} else {
		valorOriginal = valorOriginal || '';
	}

	// Verifica se esta linha está sendo recarregada - se sim, ignora alterações
	var formElement = document.forms[i];
	if (formElement && formElement.getAttribute('data-reloading') === 'true') {
		return; // Ignora alterações durante reload
	}

	if (valorOriginal != textbox.value) {
		//console.info("changed (" + i + "): " + textbox.name + ", old value: " + valorOriginal + ", new value: " + textbox.value);
		if (textbox.name === "hours") {
			requisicoesHorarios[i] = null;
			var segmentos = [], conhecido = false;
			try {
				segmentos = lerTextoHoras(textbox.value);
				conhecido = true;
			} catch (error) {
				debugLog("⚠️ Horários editados não interpretáveis para a modal:", error.message);
			}
			horarios[i] = {
				estado: conhecido ? (segmentos.length ? "conhecido" : "sem-horarios") : "nao-interpretavel",
				conhecido: conhecido, segmentos: segmentos, valor: textbox.value, pendente: true,
				erro: conhecido ? "" : "Horários não interpretáveis; a API avaliará o valor ao salvar." };
			atualizarCsvHoras(i);
			atualizarTooltipHoras(i);
		} else {
			csv[i + 1][index] = '"' + textbox.value + '"';
		}
		dojo.byId("result" + i).innerHTML = "";
		var linhaElement = dojo.byId("linha" + i);
		if (linhaElement) dojo.removeClass(linhaElement, "error");
		marcarLinhaEditada(i);
		if (textbox.name == "venuell") {
			var latlng = textbox.value.replace(/ /g, "").split(",");
			var latitude = parseFloat(latlng[0]);
			var longitude = parseFloat(latlng[1]);

			if (window.locais[i] && Number.isFinite(latitude) && Number.isFinite(longitude)) {
				window.locais[i][1] = latitude;
				window.locais[i][2] = longitude;
			}

			// Atualiza marcador no mapa
			if (window.googleMaps && window.googleMaps.moveMarker) {
				const position = { lat: latitude, lng: longitude };
				window.googleMaps.moveMarker(i, position);
			}
		}
		//console.debug(textbox.style);
		//var domNode = dijit.byId(textbox.id).domNode;
		//dojo.style(domNode, "background", "#FFFFE0");
	}
}

function atualizarItensMenuMais(i) {
	totalSelecionadas = dojo.query("input[name=selecao]:checked").length;
	(totalSelecionadas > 0) ? dijit.byId("menuSinalizar").setAttribute("disabled", false) : dijit.byId("menuSinalizar").setAttribute("disabled", true);
	(totalSelecionadas > 1) ? dijit.byId("menuItemSinalizarDuplicate").setAttribute("disabled", false) : dijit.byId("menuItemSinalizarDuplicate").setAttribute("disabled", true);
}

function editField(campo, valor) {
	var estado = obterAlvosEdicaoMultipla(campo);
	var alterados = 0;
	var index = csv[0].indexOf(campo);

	for (var alvoIndex = 0; alvoIndex < estado.alvos.length; alvoIndex++) {
		var alvo = estado.alvos[alvoIndex];
		if (alvo.widget.textbox.value === valor) continue;

		alvo.widget.set("value", valor);
		if (index !== -1 && csv[parseInt(alvo.index, 10) + 1]) {
			csv[parseInt(alvo.index, 10) + 1][index] = alvo.widget.get("value");
		}
		dojo.byId("result" + alvo.index).innerHTML = "";
		marcarLinhaEditada(alvo.index);
		alterados++;
	}

	var mensagem;
	if (alterados === 0) {
		mensagem = "Nenhum local precisou ser alterado.";
	} else {
		var campoLabel = dijit.byId("selectEditField").get("displayedValue");
		var escopo;
		if (estado.haSelecionadas) {
			escopo = alterados + (alterados === 1 ? " local selecionado" : " locais selecionados");
		} else {
			escopo = "todos os locais";
		}

		mensagem = valor === ""
			? campoLabel + " removido em " + escopo + "."
			: campoLabel + ' alterado para "' + valor + '" em ' + escopo + ".";
	}
	atualizarStatusEdicaoMultipla(mensagem, "success");
	} // Fecha initializeApplication()
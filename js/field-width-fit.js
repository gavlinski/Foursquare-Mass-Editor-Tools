/**
 * Calcula larguras mínimas de campos da lista de locais a partir do texto real
 * (canvas.measureText, sem reflow) e as expõe como CSS custom properties em
 * #listContainer. Os inputs Dojo as consomem via var() no style inline.
 */
(function () {
	'use strict';

	// Texto de referência por campo; ID do Foursquare tem 24 caracteres hex
	const FIELD_SAMPLES = {
		parentId: '0123456789abcdef01234567',
		venuell: '-23.550520, -46.633308'
	};
	// Respiro para padding/borda do TextBox Dojo e cursor
	const EXTRA_PADDING_PX = 22;

	const widthCache = new Map();
	let canvasContext = null;

	function measureText(text, font) {
		const key = font + '|' + text;
		if (widthCache.has(key)) return widthCache.get(key);
		if (!canvasContext) canvasContext = document.createElement('canvas').getContext('2d');
		canvasContext.font = font;
		const width = canvasContext.measureText(text).width;
		widthCache.set(key, width);
		return width;
	}

	function getFont(element) {
		const style = window.getComputedStyle(element);
		return style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
	}

	function applyMinWidths() {
		const container = document.getElementById('listContainer');
		if (!container) return;
		const sample = container.querySelector('input.dijitInputInner') || container.querySelector('input[type="text"]');
		if (!sample) return;

		try {
			const font = getFont(sample);
			Object.keys(FIELD_SAMPLES).forEach(function (field) {
				const px = Math.ceil(measureText(FIELD_SAMPLES[field], font) + EXTRA_PADDING_PX);
				container.style.setProperty('--fit-min-' + field, px + 'px');
			});
			console.log('📏 FieldFit: larguras mínimas calculadas');
		} catch (error) {
			console.warn('⚠️ FieldFit: usando larguras mínimas padrão', error);
		}
	}

	// Soma os mínimos reais de cada item da linha para que ela só gere scroll quando nada mais encolhe
	function applyRowMinWidth() {
		const container = document.getElementById('listContainer');
		const row = container && container.querySelector('section.row');
		const form = row && row.querySelector('form');
		if (!form) return;

		// Usa os valores finais da transição da coluna de resultado, não os intermediários
		const containerStyle = window.getComputedStyle(container);
		const resultActive = container.classList.contains('has-result-column');
		const slotWidth = parseFloat(containerStyle.getPropertyValue('--result-slot-width')) || 0;
		const padRight = parseFloat(containerStyle.getPropertyValue(
			resultActive ? '--row-pad-right-active' : '--row-pad-right-idle')) || 0;
		const formStyle = window.getComputedStyle(form);
		const gap = parseFloat(formStyle.columnGap) || 0;

		let total = 0;
		let visibleItems = 0;
		Array.prototype.forEach.call(form.children, function (item) {
			const style = window.getComputedStyle(item);
			if (style.display === 'none' || item.type === 'hidden') return;
			visibleItems++;
			if (item.id && item.id.indexOf('result') === 0) {
				// Recolhida: largura 0 e margem -5px anulam o gap do form
				total += resultActive ? slotWidth : -gap;
				return;
			}
			const flexible = parseFloat(style.flexShrink) > 0 && parseFloat(style.minWidth) > 0;
			let base = flexible ? parseFloat(style.minWidth) : item.getBoundingClientRect().width;
			if (flexible && style.boxSizing === 'content-box') {
				base += (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) +
					(parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.borderRightWidth) || 0);
			}
			total += base + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
		});
		if (!visibleItems) return;

		total += (visibleItems - 1) * gap;
		const rowStyle = window.getComputedStyle(row);
		const boxExtra = rowStyle.boxSizing !== 'border-box' ? 0 :
			(parseFloat(rowStyle.paddingLeft) || 0) + padRight +
			(parseFloat(rowStyle.borderLeftWidth) || 0) + (parseFloat(rowStyle.borderRightWidth) || 0);
		container.style.setProperty('--row-min-width', Math.ceil(total + boxExtra) + 'px');
	}

	// A coluna do ícone só é reservada enquanto houver ícone de status (carregando, salvo/sinalizado, erro); editar campos não conta
	function updateResultColumn() {
		const container = document.getElementById('listContainer');
		if (!container) return;
		const needed = !!container.querySelector('.row.error, span[id^="result"] img');
		if (container.classList.contains('has-result-column') !== needed) {
			container.classList.toggle('has-result-column', needed);
			applyRowMinWidth();
		}
	}

	function watchResultColumn() {
		const container = document.getElementById('listContainer');
		if (!container || typeof MutationObserver === 'undefined') return;
		let scheduled = false;
		let iconsChanged = false;
		new MutationObserver(function (mutations) {
			iconsChanged = iconsChanged || mutations.some(function (mutation) {
				const target = mutation.target;
				return target instanceof Element && target.closest('section.row:first-child span[id^="icone"], section.row:first-child span[id^="chainIcone"]');
			});
			if (scheduled) return;
			scheduled = true;
			window.requestAnimationFrame(function () {
				scheduled = false;
				updateResultColumn();
				if (iconsChanged) {
					iconsChanged = false;
					applyRowMinWidth();
				}
			});
		}).observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
		updateResultColumn();
	}

	function init() {
		applyMinWidths();
		applyRowMinWidth();
		watchResultColumn();
		window.addEventListener('resize', applyRowMinWidth);
		if (typeof ResizeObserver !== 'undefined') {
			const container = document.getElementById('listContainer');
			if (container) new ResizeObserver(applyRowMinWidth).observe(container);
		}
		if (document.fonts && document.fonts.ready) {
			document.fonts.ready.then(function () {
				widthCache.clear();
				applyMinWidths();
				applyRowMinWidth();
			});
		}
	}

	if (typeof dojo !== 'undefined' && dojo.addOnLoad) {
		dojo.addOnLoad(init);
	} else {
		document.addEventListener('DOMContentLoaded', init);
	}
})();

<?php
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
?>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Teste Layout - Session Status Bar</title>
    <link rel="stylesheet" type="text/css" href="../estilo.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" type="text/css" href="../includes/session-status-bar-variants.css?v=<?php echo time(); ?>">
    <style>
        :root {
            --system-font: "Inter", -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif;
        }
        
        body {
            padding: 80px 20px 20px;
            font-family: "Inter", -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif;
            background: #f5f5f5;
        }
        .test-wrapper {
            max-width: 1200px;
            margin: 0 auto;
        }
        h1 {
            text-align: center;
            color: #333;
            margin-bottom: 30px;
        }
        
        /* Seletor de variantes */
        .variant-selector {
            background: white;
            margin-bottom: 30px;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            text-align: center;
        }
        .variant-selector h2 {
            margin-bottom: 15px;
            color: #0d6efd;
        }
        .variant-selector select {
            max-width: 100%;
            box-sizing: border-box;
            padding: 10px 20px;
            font-size: 14px;
            border-radius: 6px;
            border: 2px solid #0d6efd;
            cursor: pointer;
            min-width: min(300px, 100%);
        }
        .variant-selector button {
            padding: 10px 30px;
            font-size: 14px;
            background: #0d6efd;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            margin-left: 10px;
            font-weight: 600;
        }
        .variant-selector button:hover {
            background: #0b5ed7;
        }
        
        .layout-variant {
            background: white;
            margin-bottom: 30px;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        .variant-title {
            font-size: 18px;
            font-weight: 600;
            color: #0d6efd;
            margin-bottom: 15px;
            padding-bottom: 10px;
            border-bottom: 2px solid #e9ecef;
        }
        .variant-description {
            font-size: 13px;
            color: #6c757d;
            margin-bottom: 15px;
            font-style: italic;
        }
        .demo-bar {
            /* background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%); */
            border: 1px solid #dee2e6;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            padding: 12px 16px;
            border-radius: 6px;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .preview-frame {
            display: block;
            width: 100%;
            height: 50px;
            border: 0;
        }
        
        /* ======================================
           ESTILOS DAS VARIANTES AGORA EM:
           ../includes/session-status-bar-variants.css
           ====================================== */
        .back-link {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            margin-bottom: 20px;
            color: #3498db;
            text-decoration: none;
            font-weight: 500;
            padding: 8px 0;
        }
        .back-link:hover {
            color: #2980b9;
        }
        .back-link svg {
            width: 16px;
            height: 16px;
        }
    </style>
</head>
<body>
    <div class="test-wrapper">
        <h1>🎨 Alternativas de Layout - Session Status Bar</h1>
        
        <!-- Seletor de Variantes -->
        <div class="variant-selector">
            <h2>🎯 Selecione uma variante para aplicar na barra real do topo:</h2>
            <div style="margin-bottom: 15px;">
                <label style="font-weight: 600; color: #495057; margin-right: 10px;">Variante de Conteúdo:</label>
                <select id="variant-selector">
                    <option value="">-- Escolha uma variante --</option>
                    <option value="v1">Variante 1 - Original Simplificado</option>
                    <option value="v2">Variante 2 - Tooltip + Usuário Inline</option>
                    <option value="v3">Variante 3 - Gradiente Animado + Fundo Colorido</option>
                    <option value="v4">Variante 4 - Com Foto do Usuário</option>
                    <option value="v5">Variante 5 - Modo Escuro</option>
                    <option value="v6">Variante 6 - Duas Linhas Separadas</option>
                    <option value="v7">Variante 7 - Fonte Grande</option>
                    <option value="v8" selected>Variante 8 - Duas Linhas com "Usuário:"</option>
                </select>
            </div>
            <div style="margin-bottom: 20px;">
                <label style="font-weight: 600; color: #495057; margin-right: 36px;">Estilo dos Botões:</label>
                <select id="button-style-selector">
                    <option value="solid" selected>Solid - Botões Sólidos Padrão</option>
                    <option value="outline">Outline - Bordas com Fundo Branco</option>
                    <option value="thick">Thick - Bordas Grossas + Elevação</option>
                    <option value="inverted">Inverted - Hover Mais Escuro</option>
                    <option value="gradient">Gradient - Gradiente Animado</option>
                </select>
            </div>
            <button onclick="applyVariant()">Aplicar Combinação</button>
            <button onclick="saveAsDefault()" style="background: #28a745;">💾 Salvar como Padrão</button>
            <button onclick="resetToDefault()" style="background: #6c757d;">🔄 Restaurar Original</button>
            <div id="variant-status" style="margin-top: 10px; font-size: 13px; color: #28a745; font-weight: 600; display: none;"></div>
        </div>
        
        <p>As prévias mostram as combinações sugeridas, usando o mesmo renderizador da barra real. A responsividade considera a largura de cada prévia; seus botões não executam ações.</p>
        <?php
        $previews = [
            ['Original Simplificado (Uma Linha)', '✨ Status e informações em linha única, fonte 12px, combine com qualquer estilo de botão', 'solid'],
            ['Status em Tooltip + Usuário Inline', '💡 Sugestão completa: status com contador no tooltip do indicador, informações do usuário destacadas, fonte 13px e botões Outline.', 'outline'],
            ['Gradiente Animado + Fundo Colorido 🎨', '🌈 Sugestão completa: botões com gradiente animado e fundo colorido, fonte 13px e contador de tempo.', 'gradient'],
            ['Com Foto do Usuário + Ícone Superuser PNG', '🏆 Foto circular do usuário e imagem superUserIcon.png (21x13px), fonte 12px; combine com qualquer estilo de botão.', 'solid'],
            ['Modo Escuro 🌙', '🌙 Sugestão completa: visual escuro, cores ajustadas para contraste, fonte 12px, contador e botões Inverted.', 'inverted'],
            ['Duas Linhas Separadas', '📋 Similar à original, com informações separadas e espaçamento compacto; em telas pequenas, usa uma linha.', 'solid'],
            ['Fonte 14px, Mais Espaçada e Destacada 📏', '📏 Sugestão completa: fonte maior (14px), contador e botões Thick com bordas grossas e elevação no hover.', 'thick'],
            ['Duas Linhas com "Usuário:"', '📝 Similar à original, mas com "Usuário:" em negrito, sem emoji 👤; em telas pequenas, usa uma linha.', 'solid'],
        ];
        foreach ($previews as $index => $preview):
            $variant = $index + 1;
        ?>
        <div class="layout-variant">
            <div class="variant-title">Variante <?php echo $variant; ?> - <?php echo htmlspecialchars($preview[0], ENT_QUOTES, 'UTF-8'); ?></div>
            <div class="variant-description"><?php echo htmlspecialchars($preview[1], ENT_QUOTES, 'UTF-8'); ?></div>
            <iframe class="preview-frame" data-variant="v<?php echo $variant; ?>" data-button-style="<?php echo $preview[2]; ?>"
                title="Prévia da variante <?php echo $variant; ?>" sandbox="allow-same-origin"></iframe>
        </div>
        <?php endforeach; ?>

        <!-- Demo Botão de Reabrir -->
        <div class="layout-variant" style="background: #fff3cd; border-left: 4px solid #ffc107;">
            <div class="variant-title" style="color: #856404;">🔄 Botão de Reabrir a Barra</div>
            <div style="font-size: 13px; color: #495057; line-height: 1.6;">
                <p><strong>Funcionalidade:</strong></p>
                <p>Quando o usuário clica no botão <strong>×</strong> (fechar) na barra de status, ela é ocultada e um <strong>botão flutuante de reabrir</strong> aparece no canto superior direito da tela.</p>
                
                <p><strong>Como testar:</strong></p>
                <ol style="margin: 10px 0;">
                    <li>Aplique qualquer variante usando o seletor acima</li>
                    <li>Clique no botão <strong>×</strong> no canto direito da barra de status</li>
                    <li>A barra será ocultada e um botão <strong>"📊 Status"</strong> aparecerá</li>
                    <li>Clique no botão de reabrir para restaurar a barra</li>
                </ol>
                
                <p><strong>Características do botão:</strong></p>
                <ul style="margin: 10px 0;">
                    <li><strong>Posição</strong>: Fixed no topo direito (top: 10px, right: 10px)</li>
                    <li><strong>Estilo</strong>: Fundo branco com sombra, borda sutil</li>
                    <li><strong>Ícone</strong>: 📊 (emoji de gráfico) + texto "Status"</li>
                    <li><strong>Hover</strong>: Leve elevação (transform: translateY(-2px))</li>
                    <li><strong>Z-index</strong>: 9999 para ficar acima de outros elementos</li>
                </ul>
                
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; margin-top: 15px;">
                    <strong>💡 Dica:</strong> O botão de reabrir é gerenciado pela API <code>window.sessionStatusBarAPI</code> que expõe os métodos <code>show()</code> e <code>hide()</code>.
                </div>
            </div>
        </div>
    </div>

    <!-- Inclui a barra de status real para teste -->
    <?php include '../includes/session-status-bar.php'; ?>

    <script>
        // Função de logging - fallback caso session-manager.js não tenha sido carregado
        if (typeof debugLog === 'undefined') {
            window.debugLog = function() {
                console.log.apply(console, arguments);
            };
        }
        
        window.sessionStatusBarAPI.sessionStartTime = Date.now() - (25 * 60 * 1000 + 13 * 1000);
        const demoUser = {
            name: 'João Silva',
            superuser_level: 9,
            photo: 'https://fastly.4sqi.net/img/user/260x260/1590360_ZYrr0ze4_BcykHoOxHkpoKkawwD9Guq9qPz1r7sl430Bynv972LxW1LvN_QXB8Cij6OyQwCiZ.jpg'
        };
        
        // Aplica variante selecionada NA BARRA REAL
        function applyVariant() {
            const variantSelector = document.getElementById('variant-selector');
            const buttonStyleSelector = document.getElementById('button-style-selector');
            const contentVariant = variantSelector.value;
            const buttonStyle = buttonStyleSelector.value; // Sempre usa o valor atualmente selecionado
            
            if (!contentVariant) {
                alert('Por favor, selecione uma variante de conteúdo primeiro!');
                return;
            }
            
            const statusBar = document.getElementById('session-status-bar');
            
            if (!statusBar) {
                alert('Barra de status não encontrada! Verifique se o arquivo session-status-bar.php foi incluído corretamente.');
                return;
            }
            
            // Salva no localStorage para persistência (separado)
            localStorage.setItem('content_variant', contentVariant);
            localStorage.setItem('button_style', buttonStyle);
            
            // Mostra a barra se estiver oculta
            if (window.sessionStatusBarAPI) {
                window.sessionStatusBarAPI.show();
            }
            
            // Aplica o estilo baseado na variante E estilo de botão
            applyVariantStyles(contentVariant, buttonStyle);
            
            // Feedback visual
            const variantName = variantSelector.options[variantSelector.selectedIndex].text;
            const buttonStyleName = buttonStyleSelector.options[buttonStyleSelector.selectedIndex].text;
            console.log(`✅ Aplicado: ${variantName} + ${buttonStyleName}`);
        }
        
        function applyVariantStyles(contentVariant, buttonStyle) {
            const statusBar = document.getElementById('session-status-bar');
            statusBar.className = `variant-${contentVariant}`;
            statusBar.dataset.buttonStyle = buttonStyle;
            renderVariantContent(contentVariant, buttonStyle);
            const controls = document.getElementById('session-controls');
            controls.replaceChildren();
            renderButtons(controls, contentVariant, buttonStyle);
            window.sessionStatusBarAPI.updateStatus('Conectado', 'success', true);
            window.sessionStatusBarAPI.updateUserInfo(demoUser);
        }

        function renderPreviews() {
            document.querySelectorAll('.preview-frame').forEach(frame => {
                const variant = frame.dataset.variant;
                const buttonStyle = frame.dataset.buttonStyle;
                const bar = document.createElement('div');
                bar.id = 'session-status-bar';
                bar.className = `variant-${variant}`;
                bar.dataset.buttonStyle = buttonStyle;
                renderVariantContent(variant, buttonStyle, bar);
                const controls = bar.querySelector('#session-controls');
                controls.replaceChildren();
                renderButtons(controls, variant, buttonStyle);
                const status = bar.querySelector('#session-status-text');
                if (status) status.innerHTML = 'Conectado <span class="session-timer-container">(<span class="session-timer">25:13</span>)</span>';
                const tooltipTimer = bar.querySelector('.v2-tooltip .session-timer');
                if (tooltipTimer) tooltipTimer.textContent = '25:13';
                const indicator = bar.querySelector('#session-status-indicator');
                if (indicator) indicator.style.backgroundColor = '#28a745';
                window.sessionStatusBarAPI.updateUserInfo(demoUser, bar);
                bar.querySelectorAll('[onclick]').forEach(element => element.removeAttribute('onclick'));
                const mainCss = new URL('../estilo.css?v=<?php echo time(); ?>', location.href).href;
                const variantsCss = new URL('../includes/session-status-bar-variants.css?v=<?php echo time(); ?>', location.href).href;
                frame.addEventListener('load', () => {
                    const previewBar = frame.contentDocument.querySelector('#session-status-bar');
                    const resize = () => { frame.style.height = `${Math.ceil(previewBar.getBoundingClientRect().height)}px`; };
                    new ResizeObserver(resize).observe(previewBar);
                    resize();
                }, { once: true });
                frame.srcdoc = `<!doctype html><html lang="pt-BR"><head>
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <link rel="stylesheet" href="${mainCss}">
                    <link rel="stylesheet" href="${variantsCss}">
                    <style>body{margin:0} #session-status-bar{display:block;position:static}</style>
                    </head><body>${bar.outerHTML}</body></html>`;
            });
        }

        function saveAsDefault() {
            const variantSelector = document.getElementById('variant-selector');
            const buttonStyleSelector = document.getElementById('button-style-selector');
            const contentVariant = variantSelector.value;
            const buttonStyle = buttonStyleSelector.value;
            
            if (!contentVariant) {
                alert('Por favor, selecione e aplique uma variante primeiro!');
                return;
            }
            
            // Salva no localStorage (dual configuration)
            localStorage.setItem('default_content_variant', contentVariant);
            localStorage.setItem('default_button_style', buttonStyle);
            
            // Feedback visual
            const status = document.getElementById('variant-status');
            status.textContent = `✅ Configuração salva: ${contentVariant.toUpperCase()} + ${buttonStyle}`;
            status.style.display = 'block';
            
            setTimeout(() => {
                status.style.display = 'none';
            }, 3000);
            
            console.log(`✅ Padrão salvo: ${contentVariant} + ${buttonStyle}`);
        }
        
        function resetToDefault() {
            localStorage.removeItem('default_content_variant');
            localStorage.removeItem('default_button_style');
            localStorage.removeItem('content_variant');
            localStorage.removeItem('button_style');
            
            // Feedback visual
            const status = document.getElementById('variant-status');
            status.textContent = '🔄 Restaurado para padrão: V8 + Solid';
            status.style.color = '#6c757d';
            status.style.display = 'block';
            
            setTimeout(() => {
                status.style.display = 'none';
                status.style.color = '#28a745';
            }, 3000);
            
            // Reaplica V8 + solid
            const variantSelector = document.getElementById('variant-selector');
            const buttonStyleSelector = document.getElementById('button-style-selector');
            variantSelector.value = 'v8';
            buttonStyleSelector.value = 'solid';
            applyVariant();
            
            console.log('🔄 Restaurado para padrão: V8 + Solid');
        }
        
        // Força mostrar a barra de status para teste
        window.addEventListener('load', function() {
            renderPreviews();
            if (window.sessionStatusBarAPI) {
                window.sessionStatusBarAPI.show();
            }
            
            // Listener para sugerir estilo de botão baseado na variante selecionada
            const variantSelector = document.getElementById('variant-selector');
            const buttonStyleSelector = document.getElementById('button-style-selector');
            
            variantSelector.addEventListener('change', function() {
                const variant = this.value;
                // Sugere estilos específicos para certas variantes (usuário pode mudar depois)
                if (variant === 'v2') {
                    buttonStyleSelector.value = 'outline';
                } else if (variant === 'v3') {
                    buttonStyleSelector.value = 'gradient';
                } else if (variant === 'v5') {
                    buttonStyleSelector.value = 'inverted';
                } else if (variant === 'v7') {
                    buttonStyleSelector.value = 'thick';
                }
                // Outras variantes mantêm seleção atual do usuário
            });
            
            // Aplica configuração salva (dual: content + button style)
            const defaultContentVariant = localStorage.getItem('default_content_variant');
            const defaultButtonStyle = localStorage.getItem('default_button_style');
            const contentVariant = localStorage.getItem('content_variant') || defaultContentVariant || 'v8';
            const buttonStyle = localStorage.getItem('button_style') || defaultButtonStyle || 'solid';
            
            // Reutiliza as variáveis já declaradas acima
            variantSelector.value = contentVariant;
            buttonStyleSelector.value = buttonStyle;
            
            // Auto-aplica a configuração salva
            setTimeout(() => {
                applyVariant();
                console.log(`🎨 Auto-aplicado: ${contentVariant.toUpperCase()} + ${buttonStyle}`);
            }, 500);
        });
    </script>
    
    <footer style="text-align: center; padding: 30px 20px; margin-top: 40px; border-top: 2px solid #e0e0e0;">
        <a href="index.php" style="display: inline-flex; align-items: center; gap: 8px; color: #3498db; text-decoration: none; padding: 12px 24px; border-radius: 8px; background: #f8f9fa; font-weight: 500; font-size: 14px; transition: all 0.2s; border: 1px solid #dee2e6;" onmouseover="this.style.color='#2980b9'; this.style.background='#e9ecef'; this.style.borderColor='#ced4da';" onmouseout="this.style.color='#3498db'; this.style.background='#f8f9fa'; this.style.borderColor='#dee2e6';">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm3.5 7.5a.5.5 0 0 1 0 1H5.707l2.147 2.146a.5.5 0 0 1-.708.708l-3-3a.5.5 0 0 1 0-.708l3-3a.5.5 0 1 1 .708.708L5.707 7.5H11.5z"/>
            </svg>
            Voltar para Debug
        </a>
    </footer>
</body>
</html>

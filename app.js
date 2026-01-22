        // ===== CONFIGURATION =====
        const CONFIG = {
            GROQ_API_KEY: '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',
            GROQ_API_URL: 'https://api.groq.com/openai/v1',
            DEFAULT_MODEL: 'llama-3.3-70b-versatile',
            MODELS: {
                'llama-3.3-70b-versatile': { name: 'Llama 3.3 70B', icon: 'crown', desc: 'Tốt nhất - Đa năng' },
                'llama-3.1-8b-instant': { name: 'Llama 3.1 8B', icon: 'bolt', desc: 'Nhanh - Hiệu quả' },
                'mixtral-8x7b-32768': { name: 'Mixtral 8x7B', icon: 'code', desc: 'Code & Kỹ thuật' },
                'gemma2-9b-it': { name: 'Gemma2 9B', icon: 'lightbulb', desc: 'Sáng tạo & Ý tưởng' }
            }
        };

        // ===== STATE MANAGEMENT =====
        const state = {
            currentChat: null,
            chats: {},
            settings: {
                temperature: 0.7,
                maxTokens: 2048,
                contextWindow: 20,
                autoScroll: true,
                markdownRender: true,
                darkMode: true,
                autoSave: true
            },
            stats: {
                totalTokens: 0,
                totalMessages: 0,
                apiConnected: false
            },
            ui: {
                sidebarOpen: false,
                settingsOpen: false,
                modelDropdownOpen: false
            }
        };

        // ===== INITIALIZATION =====
        document.addEventListener('DOMContentLoaded', async () => {
            await initializeApp();
            setupEventListeners();
            checkAPIStatus();
        });

        async function initializeApp() {
            loadSettings();
            loadChats();
            updateUI();
            renderChatList();
            showWelcomeScreen();
            
            // Initialize markdown parser
            window.md = window.markdownit({
                html: true,
                linkify: true,
                typographer: true,
                highlight: function (str, lang) {
                    if (lang && hljs.getLanguage(lang)) {
                        try {
                            return hljs.highlight(str, { language: lang }).value;
                        } catch (__) {}
                    }
                    return '';
                }
            });
            
            showToast('Chào mừng đến với KHANHPC AI!', 'Hệ thống đã sẵn sàng.', 'success');
        }

        // ===== API FUNCTIONS =====
        async function checkAPIStatus() {
            try {
                const response = await fetch(`${CONFIG.GROQ_API_URL}/models`, {
                    headers: {
                        'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`,
                        'Content-Type': 'application/json'
                    }
                });
                
                if (response.ok) {
                    state.stats.apiConnected = true;
                    document.getElementById('apiStatus').textContent = '✓';
                    document.getElementById('apiStatus').style.color = '#10b981';
                } else {
                    throw new Error(`API Error: ${response.status}`);
                }
            } catch (error) {
                state.stats.apiConnected = false;
                document.getElementById('apiStatus').textContent = '✗';
                document.getElementById('apiStatus').style.color = '#ef4444';
                showToast('Lỗi kết nối API', error.message, 'error');
            }
        }

        // FIXED: ĐÃ SỬA LỖI MESSAGES FORMAT
        async function sendMessage(message, options = {}) {
            if (!message.trim() || !state.stats.apiConnected) return;
            
            const chat = state.currentChat ? state.chats[state.currentChat] : createNewChat();
            
            // Add user message to chat
            addMessageToChat(chat.id, message, 'user');
            
            // Show loading
            showLoading(true);
            
            try {
                // Prepare messages for API - FIXED FORMAT
                const messages = chat.messages.map(msg => ({
                    role: msg.role === 'ai' ? 'assistant' : msg.role,
                    content: msg.content
                }));
                
                // Add current message
                messages.push({ role: 'user', content: message });
                
                // Limit context window
                const limitedMessages = messages.slice(-state.settings.contextWindow);
                
                const response = await fetch(`${CONFIG.GROQ_API_URL}/chat/completions`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: options.model || chat.model || CONFIG.DEFAULT_MODEL,
                        messages: limitedMessages,
                        max_tokens: options.maxTokens || state.settings.maxTokens,
                        temperature: options.temperature || state.settings.temperature,
                        stream: false
                    })
                });
                
                if (!response.ok) {
                    const errorData = await response.json();
                    let errorMessage = errorData.error?.message || `API Error: ${response.status}`;
                    
                    // Parse error for better message
                    if (errorMessage.includes('role')) {
                        errorMessage = 'Lỗi định dạng tin nhắn. Vui lòng thử lại.';
                    }
                    
                    throw new Error(errorMessage);
                }
                
                const data = await response.json();
                const aiResponse = data.choices[0].message.content;
                
                // Add AI response to chat
                addMessageToChat(chat.id, aiResponse, 'ai', data.usage);
                
                // Update stats
                state.stats.totalTokens += data.usage.total_tokens || 0;
                state.stats.totalMessages += 2;
                updateStats();
                
                // Save chats
                saveChats();
                
            } catch (error) {
                console.error('Error sending message:', error);
                addMessageToChat(chat.id, `❌ **Lỗi:** ${error.message}\n\nVui lòng thử lại sau.`, 'ai');
                showToast('Lỗi khi gửi tin nhắn', error.message, 'error');
            } finally {
                showLoading(false);
            }
        }

        // ===== CHAT MANAGEMENT =====
        function createNewChat() {
            const id = 'chat_' + Date.now();
            const chat = {
                id,
                title: 'Cuộc trò chuyện mới',
                model: CONFIG.DEFAULT_MODEL,
                messages: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                tokens: 0
            };
            
            state.chats[id] = chat;
            state.currentChat = id;
            
            saveChats();
            renderChatList();
            showChat(chat);
            
            return chat;
        }

        function addMessageToChat(chatId, content, role, usage = null) {
            const chat = state.chats[chatId];
            if (!chat) return;
            
            const message = {
                id: 'msg_' + Date.now(),
                content,
                role,
                timestamp: new Date().toISOString(),
                usage: usage || {}
            };
            
            chat.messages.push(message);
            chat.updatedAt = new Date().toISOString();
            chat.tokens += usage?.total_tokens || 0;
            
            // Update chat title if this is first AI message
            if (chat.messages.length === 2 && role === 'ai') {
                generateChatTitle(chatId, content);
            }
            
            renderMessage(message);
            scrollToBottom();
        }

        function showChat(chat) {
            state.currentChat = chat.id;
            
            // Hide welcome screen
            document.getElementById('welcomeScreen').style.display = 'none';
            document.getElementById('chatMessages').style.display = 'flex';
            
            // Clear and render messages
            const messagesContainer = document.getElementById('chatMessages');
            messagesContainer.innerHTML = '';
            
            chat.messages.forEach(message => renderMessage(message));
            
            // Update UI
            updateUI();
            renderChatList();
            
            // Focus input
            document.getElementById('userInput').focus();
        }

        function showWelcomeScreen() {
            document.getElementById('welcomeScreen').style.display = 'flex';
            document.getElementById('chatMessages').style.display = 'none';
            state.currentChat = null;
            updateUI();
        }

        // ===== UI FUNCTIONS =====
        function renderChatList() {
            const container = document.getElementById('chatList');
            const chats = Object.values(state.chats).sort((a, b) => 
                new Date(b.updatedAt) - new Date(a.updatedAt)
            );
            
            container.innerHTML = chats.map(chat => `
                <div class="chat-item ${chat.id === state.currentChat ? 'active' : ''}" 
                     data-chat-id="${chat.id}">
                    <div class="chat-title">${chat.title}</div>
                    <div class="chat-preview">${getLastMessagePreview(chat)}</div>
                </div>
            `).join('');
        }

        function renderMessage(message) {
            const container = document.getElementById('chatMessages');
            const isUser = message.role === 'user';
            
            const messageHtml = `
                <div class="message ${isUser ? 'user-message' : 'ai-message'}">
                    <div class="message-avatar">
                        <i class="fas fa-${isUser ? 'user' : 'robot'}"></i>
                    </div>
                    <div class="message-content">
                        <div class="message-text">
                            ${state.settings.markdownRender ? window.md.render(message.content) : message.content}
                        </div>
                        <div class="message-actions">
                            <button class="message-action copy-btn" title="Sao chép">
                                <i class="fas fa-copy"></i>
                            </button>
                            ${!isUser ? `
                                <button class="message-action regenerate-btn" title="Tạo lại">
                                    <i class="fas fa-redo"></i>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                </div>
            `;
            
            container.innerHTML += messageHtml;
            
            // Highlight code blocks
            if (state.settings.markdownRender) {
                setTimeout(() => {
                    container.querySelectorAll('pre code').forEach(block => {
                        hljs.highlightElement(block);
                    });
                }, 0);
            }
            
            // Add event listeners
            const lastMessage = container.lastElementChild;
            const copyBtn = lastMessage.querySelector('.copy-btn');
            const regenerateBtn = lastMessage.querySelector('.regenerate-btn');
            
            if (copyBtn) {
                copyBtn.addEventListener('click', () => {
                    copyToClipboard(message.content);
                    showToast('Đã sao chép', 'Nội dung đã được sao chép vào clipboard.', 'success');
                });
            }
            
            if (regenerateBtn) {
                regenerateBtn.addEventListener('click', () => {
                    const chat = state.chats[state.currentChat];
                    const lastUserMessage = chat.messages
                        .filter(m => m.role === 'user')
                        .pop();
                    
                    if (lastUserMessage) {
                        // Remove this AI message and regenerate
                        chat.messages = chat.messages.filter(m => m.id !== message.id);
                        showChat(chat);
                        sendMessage(lastUserMessage.content);
                    }
                });
            }
        }

        function updateUI() {
            // Update model display
            const currentModel = state.currentChat ? 
                state.chats[state.currentChat].model : CONFIG.DEFAULT_MODEL;
            const modelInfo = CONFIG.MODELS[currentModel];
            
            if (modelInfo) {
                document.getElementById('currentModel').textContent = modelInfo.name;
            }
            
            // Update stats
            document.getElementById('totalTokens').textContent = state.stats.totalTokens;
            document.getElementById('totalMessages').textContent = state.stats.totalMessages;
            
            // Update settings UI
            document.getElementById('temperature').value = state.settings.temperature;
            document.getElementById('maxTokens').value = state.settings.maxTokens;
            document.getElementById('contextWindow').value = state.settings.contextWindow;
            document.getElementById('tempValue').textContent = state.settings.temperature;
            document.getElementById('tokensValue').textContent = state.settings.maxTokens;
            document.getElementById('contextValue').textContent = state.settings.contextWindow;
            
            // Update checkboxes
            document.getElementById('darkMode').checked = state.settings.darkMode;
            document.getElementById('autoScroll').checked = state.settings.autoScroll;
            document.getElementById('markdownRender').checked = state.settings.markdownRender;
            document.getElementById('autoSave').checked = state.settings.autoSave;
            
            // Update UI state
            document.getElementById('sidebar').classList.toggle('active', state.ui.sidebarOpen);
            document.getElementById('settingsPanel').classList.toggle('show', state.ui.settingsOpen);
            document.getElementById('modelDropdown').classList.toggle('show', state.ui.modelDropdownOpen);
        }

        function updateStats() {
            document.getElementById('totalTokens').textContent = state.stats.totalTokens;
            document.getElementById('totalMessages').textContent = state.stats.totalMessages;
        }

        function showLoading(show) {
            document.getElementById('loadingOverlay').style.display = show ? 'flex' : 'none';
        }

        // ===== UTILITY FUNCTIONS =====
        function getLastMessagePreview(chat) {
            const lastMessage = chat.messages[chat.messages.length - 1];
            if (!lastMessage) return 'Chưa có tin nhắn';
            
            const content = lastMessage.content;
            return content.length > 40 ? content.substring(0, 40) + '...' : content;
        }

        function formatTime(isoString) {
            const date = new Date(isoString);
            return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        }

        async function generateChatTitle(chatId, firstMessage) {
            try {
                const response = await fetch(`${CONFIG.GROQ_API_URL}/chat/completions`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: 'llama-3.1-8b-instant',
                        messages: [
                            {
                                role: 'system',
                                content: 'Tạo tiêu đề ngắn gọn (3-5 từ) cho cuộc trò chuyện này. Chỉ trả về tiêu đề.'
                            },
                            { role: 'user', content: firstMessage }
                        ],
                        max_tokens: 20,
                        temperature: 0.3
                    })
                });
                
                if (response.ok) {
                    const data = await response.json();
                    const title = data.choices[0].message.content.trim().replace(/["']/g, '');
                    state.chats[chatId].title = title;
                    renderChatList();
                    saveChats();
                }
            } catch (error) {
                console.error('Error generating title:', error);
            }
        }

        function copyToClipboard(text) {
            navigator.clipboard.writeText(text).catch(console.error);
        }

        function scrollToBottom() {
            if (state.settings.autoScroll) {
                const container = document.getElementById('chatMessages');
                setTimeout(() => {
                    container.scrollTop = container.scrollHeight;
                }, 100);
            }
        }

        function showToast(title, message, type = 'info') {
            const container = document.getElementById('toastContainer');
            const toastId = 'toast_' + Date.now();
            
            const toast = document.createElement('div');
            toast.className = `toast ${type}`;
            toast.id = toastId;
            toast.innerHTML = `
                <div class="toast-icon">
                    <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i>
                </div>
                <div>
                    <div style="font-weight: 500; font-size: 0.9375rem;">${title}</div>
                    <div style="font-size: 0.875rem; color: var(--text-tertiary);">${message}</div>
                </div>
            `;
            
            container.appendChild(toast);
            
            // Show toast
            setTimeout(() => toast.classList.add('show'), 10);
            
            // Auto remove
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 300);
            }, 4000);
        }

        // ===== STORAGE FUNCTIONS =====
        function loadSettings() {
            const saved = localStorage.getItem('KHANHPCAI_settings');
            if (saved) {
                Object.assign(state.settings, JSON.parse(saved));
            }
        }

        function saveSettings() {
            localStorage.setItem('KHANHPCAI_settings', JSON.stringify(state.settings));
        }

        function loadChats() {
            const saved = localStorage.getItem('KHANHPCAI_chats');
            if (saved) {
                state.chats = JSON.parse(saved);
                
                // Calculate total stats
                state.stats.totalTokens = Object.values(state.chats).reduce((sum, chat) => sum + (chat.tokens || 0), 0);
                state.stats.totalMessages = Object.values(state.chats).reduce((sum, chat) => sum + (chat.messages?.length || 0), 0);
            }
        }

        function saveChats() {
            if (state.settings.autoSave) {
                localStorage.setItem('KHANHPCAI_chats', JSON.stringify(state.chats));
            }
        }

        // ===== EVENT LISTENERS =====
        function setupEventListeners() {
            // New chat button
            document.getElementById('newChatBtn').addEventListener('click', createNewChat);
            
            // Menu toggle
            document.getElementById('menuToggle').addEventListener('click', () => {
                state.ui.sidebarOpen = !state.ui.sidebarOpen;
                updateUI();
            });
            
            // Settings toggle
            document.getElementById('settingsToggle').addEventListener('click', () => {
                state.ui.settingsOpen = true;
                updateUI();
            });
            
            document.getElementById('closeSettingsBtn').addEventListener('click', () => {
                state.ui.settingsOpen = false;
                updateUI();
            });
            
            // Model dropdown
            document.getElementById('modelBadge').addEventListener('click', (e) => {
                e.stopPropagation();
                state.ui.modelDropdownOpen = !state.ui.modelDropdownOpen;
                updateUI();
            });
            
            // Model selection
            document.querySelectorAll('.model-option').forEach(option => {
                option.addEventListener('click', () => {
                    const model = option.dataset.model;
                    if (state.currentChat) {
                        state.chats[state.currentChat].model = model;
                        saveChats();
                        updateUI();
                    }
                    state.ui.modelDropdownOpen = false;
                    updateUI();
                    showToast('Đã đổi mô hình', `Chuyển sang ${CONFIG.MODELS[model].name}`, 'success');
                });
            });
            
            // Chat list clicks
            document.addEventListener('click', (e) => {
                const chatItem = e.target.closest('.chat-item');
                if (chatItem) {
                    const chatId = chatItem.dataset.chatId;
                    showChat(state.chats[chatId]);
                }
                
                // Close dropdowns when clicking outside
                if (!e.target.closest('.model-badge')) {
                    state.ui.modelDropdownOpen = false;
                    updateUI();
                }
                
                if (!e.target.closest('.settings-panel') && !e.target.closest('#settingsToggle')) {
                    state.ui.settingsOpen = false;
                    updateUI();
                }
            });
            
            // Send message
            const userInput = document.getElementById('userInput');
            const sendButton = document.getElementById('sendButton');
            
            sendButton.addEventListener('click', () => {
                const message = userInput.value.trim();
                if (message) {
                    if (!state.currentChat) createNewChat();
                    sendMessage(message);
                    userInput.value = '';
                    adjustTextareaHeight();
                }
            });
            
            // Enter to send, Shift+Enter for new line
            userInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendButton.click();
                }
            });
            
            userInput.addEventListener('input', adjustTextareaHeight);
            
            // Quick starter cards
            document.querySelectorAll('.starter-card').forEach(card => {
                card.addEventListener('click', () => {
                    const prompt = card.dataset.prompt;
                    createNewChat();
                    userInput.value = prompt;
                    userInput.focus();
                    adjustTextareaHeight();
                    showToast('Đã tạo hội thoại mới', 'Hãy nhấn Enter để gửi câu hỏi.', 'success');
                });
            });
            
            // Tool buttons
            document.getElementById('formatCodeBtn').addEventListener('click', () => {
                const text = userInput.value.trim();
                if (text) {
                    sendMessage(`Hãy định dạng code sau:\n\n${text}`, { temperature: 0.3 });
                }
            });
            
            document.getElementById('translateBtn').addEventListener('click', () => {
                const text = userInput.value.trim();
                if (text) {
                    sendMessage(`Hãy dịch sang tiếng Anh:\n\n${text}`, { temperature: 0.2 });
                }
            });
            
            document.getElementById('summarizeBtn').addEventListener('click', () => {
                const text = userInput.value.trim();
                if (text) {
                    sendMessage(`Hãy tóm tắt nội dung sau:\n\n${text}`, { temperature: 0.2, maxTokens: 500 });
                }
            });
            
            document.getElementById('improveBtn').addEventListener('click', () => {
                const text = userInput.value.trim();
                if (text) {
                    sendMessage(`Hãy cải thiện văn bản sau:\n\n${text}`, { temperature: 0.7 });
                }
            });
            
            // Export button
            document.getElementById('exportBtn').addEventListener('click', exportChat);
            document.getElementById('exportAllBtn').addEventListener('click', exportAllChats);
            
            // Clear history
            document.getElementById('clearHistoryBtn').addEventListener('click', () => {
                if (confirm('Xóa toàn bộ lịch sử hội thoại?')) {
                    state.chats = {};
                    state.currentChat = null;
                    saveChats();
                    renderChatList();
                    showWelcomeScreen();
                    showToast('Đã xóa lịch sử', 'Tất cả hội thoại đã được xóa.', 'success');
                }
            });
            
            // Clear all data
            document.getElementById('clearAllBtn').addEventListener('click', () => {
                if (confirm('Xóa toàn bộ dữ liệu và cài đặt?')) {
                    localStorage.clear();
                    location.reload();
                }
            });
            
            // Settings changes
            document.getElementById('temperature').addEventListener('input', (e) => {
                state.settings.temperature = parseFloat(e.target.value);
                document.getElementById('tempValue').textContent = state.settings.temperature;
                saveSettings();
            });
            
            document.getElementById('maxTokens').addEventListener('input', (e) => {
                state.settings.maxTokens = parseInt(e.target.value);
                document.getElementById('tokensValue').textContent = state.settings.maxTokens;
                saveSettings();
            });
            
            document.getElementById('contextWindow').addEventListener('input', (e) => {
                state.settings.contextWindow = parseInt(e.target.value);
                document.getElementById('contextValue').textContent = state.settings.contextWindow;
                saveSettings();
            });
            
            // Checkboxes
            const checkboxes = ['darkMode', 'autoScroll', 'markdownRender', 'autoSave'];
            checkboxes.forEach(id => {
                document.getElementById(id).addEventListener('change', (e) => {
                    state.settings[id] = e.target.checked;
                    saveSettings();
                    
                    if (id === 'markdownRender' && state.currentChat) {
                        // Re-render messages
                        const chat = state.chats[state.currentChat];
                        showChat(chat);
                    }
                });
            });
            
            // Close dropdowns on escape
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    state.ui.modelDropdownOpen = false;
                    state.ui.settingsOpen = false;
                    updateUI();
                }
            });
        }

        function adjustTextareaHeight() {
            const textarea = document.getElementById('userInput');
            textarea.style.height = 'auto';
            textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
        }

        function exportChat() {
            if (!state.currentChat) return;
            
            const chat = state.chats[state.currentChat];
            let content = `KHANHPC AI - ${chat.title}\n`;
            content += `Ngày: ${new Date(chat.updatedAt).toLocaleString('vi-VN')}\n`;
            content += `Model: ${CONFIG.MODELS[chat.model]?.name || chat.model}\n`;
            content += '='.repeat(50) + '\n\n';
            
            chat.messages.forEach(msg => {
                const role = msg.role === 'user' ? 'BẠN' : 'AI';
                content += `${role}:\n`;
                content += msg.content + '\n\n';
            });
            
            downloadFile(`KHANHPCAI-${chat.title.replace(/\s+/g, '-')}.txt`, content);
            showToast('Đã xuất chat', 'Chat đã được xuất thành file văn bản.', 'success');
        }

        function exportAllChats() {
            const data = {
                version: '1.0',
                exportedAt: new Date().toISOString(),
                chats: state.chats,
                stats: state.stats,
                settings: state.settings
            };
            
            downloadFile('KHANHPCAI-backup.json', JSON.stringify(data, null, 2));
            showToast('Đã xuất backup', 'Toàn bộ dữ liệu đã được sao lưu.', 'success');
        }

        function downloadFile(filename, content) {
            const blob = new Blob([content], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }
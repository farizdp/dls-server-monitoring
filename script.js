document.addEventListener('DOMContentLoaded', () => {
    const refreshBtn = document.getElementById('refresh-btn');
    const lastUpdatedEl = document.getElementById('last-updated');

    // UI Elements
    const systemInfoEl = document.getElementById('system-info');
    const cpuUsageVal = document.getElementById('cpu-usage-val');
    const cpuBar = document.getElementById('cpu-bar');
    const cpuDetails = document.getElementById('cpu-details');

    // Memory
    const memUsed = document.getElementById('mem-used');
    const memBar = document.getElementById('mem-bar');
    const memTotal = document.getElementById('mem-total');
    const memFree = document.getElementById('mem-free');

    // Lists
    const diskList = document.getElementById('disk-list');
    const networkList = document.getElementById('network-list');
    const processList = document.getElementById('process-list');
    const serviceList = document.getElementById('service-list');

    // Fetch Function
    async function fetchData() {
        refreshBtn.disabled = true;
        refreshBtn.textContent = 'Refreshing...';

        try {
            // Step 1: Trigger the bash script via the Python backend
            // We use POST to avoid caching and semantically triggers an action
            const scriptResponse = await fetch('/api/refresh', { method: 'POST' });

            if (!scriptResponse.ok) {
                const errorData = await scriptResponse.json();
                console.error('Script execution failed:', errorData);
                // We might still want to try fetching the metrics even if the script failed, 
                // or we can throw an error. Let's Warn but proceed.
                alert(`Warning: Script execution failed: ${errorData.message || 'Unknown error'}`);
            }

            // Step 2: Fetch the updated metrics file
            // Add a timestamp query param to prevent browser caching
            const response = await fetch(`metrics.txt?t=${new Date().getTime()}`);
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            const data = await response.json();
            render(data);

            // Update timestamp
            let timeStr = 'N/A';
            if (data.timestamp) {
                // Use timestamp from JSON data (Creation time)
                const date = new Date(data.timestamp);
                timeStr = date.toLocaleString();
            } else {
                // Fallback: Try to get Last-Modified header
                const lastMod = response.headers.get('Last-Modified');
                if (lastMod) {
                    timeStr = new Date(lastMod).toLocaleString();
                } else {
                    timeStr = new Date().toLocaleString();
                }
            }
            lastUpdatedEl.textContent = `Last Updated: ${timeStr}`;
        } catch (error) {
            console.error('Error fetching metrics:', error);
            alert('Failed to load metrics.txt. Please check if the file exists and is accessible.');
        } finally {
            refreshBtn.disabled = false;
            refreshBtn.textContent = 'Refresh Data';
        }
    }

    // Helper: Check Threshold
    function checkThreshold(value, threshold, elementIds) {
        const isWarning = value > threshold;

        elementIds.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;

            if (isWarning) {
                el.classList.add('warning');
                if (el.tagName === 'SPAN' && el.classList.contains('metric-value')) {
                    el.classList.add('warning-icon');
                }
            } else {
                el.classList.remove('warning', 'warning-icon');
            }
        });

        return isWarning;
    }

    // Render Function
    function render(data) {
        // 1. System Info
        if (data.system) {
            systemInfoEl.innerHTML = `
                <div class="sys-item">
                    <span class="sys-label">Hostname</span>
                    <span class="sys-val">${data.system.hostname}</span>
                </div>
                <div class="sys-item">
                    <span class="sys-label">OS Version</span>
                    <span class="sys-val">${data.system.os}</span>
                </div>
                <div class="sys-item">
                    <span class="sys-label">Kernel</span>
                    <span class="sys-val">${data.system.kernel}</span>
                </div>
                <div class="sys-item">
                    <span class="sys-label">Uptime</span>
                    <span class="sys-val">${data.system.uptime}</span>
                </div>
            `;
        }

        // 2. CPU
        if (data.cpu) {
            cpuUsageVal.textContent = `${data.cpu.usage_percent}%`;
            cpuBar.style.width = `${Math.min(data.cpu.usage_percent, 100)}%`;

            // Warning Check (Threshold: 80%)
            const isCpuWarning = checkThreshold(data.cpu.usage_percent, 80, ['cpu-usage-val']);
            if (isCpuWarning) {
                cpuBar.classList.add('warning-bg');
                document.querySelector('.cpu-card').classList.add('warning-border');
            } else {
                cpuBar.classList.remove('warning-bg');
                document.querySelector('.cpu-card').classList.remove('warning-border');
            }

            cpuDetails.innerHTML = `
                <div class="cpu-grid">
                    <div class="cpu-stat-item cpu-model">
                        <span class="cpu-stat-label">Model</span>
                        <span class="cpu-stat-val">${data.cpu.model}</span>
                    </div>
                    <div class="cpu-stat-item">
                        <span class="cpu-stat-label">Cores</span>
                        <span class="cpu-stat-val">${data.cpu.cores}</span>
                    </div>
                    <div class="cpu-stat-item">
                        <span class="cpu-stat-label">Load Avg</span>
                        <span class="cpu-stat-val">${data.cpu.load_avg.join(' | ')}</span>
                    </div>
                </div>
            `;
        }

        // 3. Memory
        if (data.memory) {
            const usedPercent = (data.memory.used_mb / data.memory.total_mb) * 100;
            memUsed.textContent = `${data.memory.used_mb} MB`;
            memBar.style.width = `${usedPercent}%`;

            // Warning Check (Threshold: 80%)
            const isMemWarning = checkThreshold(usedPercent, 80, ['mem-used']);
            if (isMemWarning) {
                memBar.classList.add('warning-bg');
                document.querySelector('.memory-card').classList.add('warning-border');
            } else {
                memBar.classList.remove('warning-bg');
                document.querySelector('.memory-card').classList.remove('warning-border');
            }

            memTotal.textContent = `${data.memory.total_mb} MB`;
            memFree.textContent = `${data.memory.free_mb} MB`;
        }

        // 4. Disk
        if (data.disk && Array.isArray(data.disk)) {
            diskList.innerHTML = data.disk.map(d => {
                const isWarning = d.usage_percent > 90;
                const warningClass = isWarning ? 'warning warning-icon' : '';
                const barWarningClass = isWarning ? 'warning-bg' : '';

                return `
                <div class="disk-item">
                    <div class="metric-row">
                        <span class="metric-name">${d.mount}</span>
                        <span class="metric-value ${warningClass}">${d.usage_percent}% Used</span>
                    </div>
                    <div class="progress-bar-container">
                        <div class="progress-bar ${barWarningClass}" style="width: ${d.usage_percent}%"></div>
                    </div>
                    <div class="metric-row small">
                        <span>Used: ${d.used_gb} GB</span>
                        <span>Total: ${d.total_gb} GB</span>
                    </div>
                </div>
            `}).join('');
        }

        // 5. Network
        if (data.network && Array.isArray(data.network)) {
            networkList.innerHTML = data.network.map(n => `
                <div class="disk-item">
                    <div class="metric-row">
                        <span class="metric-name" style="color: var(--primary-red)">${n.interface}</span>
                        <span class="metric-value">${n.ip}</span>
                    </div>
                    <div class="metric-row small">
                        <span>RX: ${n.rx_bytes}</span>
                        <span>TX: ${n.tx_bytes}</span>
                    </div>
                </div>
            `).join('');
        }

        // 6. Services (New Feature)
        if (data.services && Array.isArray(data.services)) {
            serviceList.innerHTML = data.services.map(s => {
                const statusClass = s.status === 'running' ? 'status-running' : 'status-failed';
                const icon = s.status === 'running' ? '✓' : '✕';

                return `
                <div class="service-item">
                    <span class="service-name">${s.name}</span>
                    <span class="status-badge ${statusClass}">
                        ${icon} ${s.status}
                    </span>
                    <div class="metric-row small" style="justify-content:center; margin-top:0.5rem">
                        <span>Uptime: ${s.uptime}</span>
                    </div>
                </div>
            `}).join('');
        }

        // 7. Processes
        if (data.processes && Array.isArray(data.processes)) {
            processList.innerHTML = data.processes.map(p => `
                <tr>
                    <td>${p.pid}</td>
                    <td>${p.user}</td>
                    <td>${p.command}</td>
                    <td>${p.cpu}%</td>
                    <td>${p.mem}%</td>
                </tr>
            `).join('');
        }
    }

    // Handlers
    refreshBtn.addEventListener('click', fetchData);

    // Initial Load
    fetchData();
});

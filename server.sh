#!/bin/bash

# Function to get system info
get_system_info() {
    HOSTNAME=$(hostname)
    OS=$(cat /etc/os-release | grep "PRETTY_NAME" | cut -d'"' -f2)
    KERNEL=$(uname -r)
    UPTIME=$(uptime -p | sed 's/up //')
}

# Function to get CPU info
get_cpu_info() {
    CPU_MODEL=$(cat /proc/cpuinfo | grep "model name" | head -1 | cut -d':' -f2 | xargs)
    CPU_CORES=$(nproc)
    CPU_USAGE=$(top -bn2 -d 0.5 | grep "Cpu(s)" | tail -1 | awk '{print $2}' | cut -d'%' -f1)
    LOAD_1=$(cat /proc/loadavg | awk '{print $1}')
    LOAD_5=$(cat /proc/loadavg | awk '{print $2}')
    LOAD_15=$(cat /proc/loadavg | awk '{print $3}')
}

# Function to get memory info
get_memory_info() {
    MEMORY_TOTAL=$(free -m | awk '/Mem:/ {print $2}')
    MEMORY_USED=$(free -m | awk '/Mem:/ {print $3}')
    MEMORY_FREE=$(free -m | awk '/Mem:/ {print $4}')
    MEMORY_CACHED=$(free -m | awk '/Mem:/ {print $6}')
    SWAP_TOTAL=$(free -m | awk '/Swap:/ {print $2}')
    SWAP_USED=$(free -m | awk '/Swap:/ {print $3}')
}

# Function to get disk info
get_disk_info() {
    DISK_JSON=""
    while read -r line; do
        MOUNT=$(echo "$line" | awk '{print $6}')
        TOTAL=$(echo "$line" | awk '{print $2}' | sed 's/G//')
        USED=$(echo "$line" | awk '{print $3}' | sed 's/G//')
        FREE=$(echo "$line" | awk '{print $4}' | sed 's/G//')
        USAGE=$(echo "$line" | awk '{print $5}' | sed 's/%//')

        if [[ "$DISK_JSON" != "" ]]; then
            DISK_JSON="$DISK_JSON,"
        fi
        DISK_JSON="$DISK_JSON
    { \"mount\": \"$MOUNT\", \"total_gb\": $TOTAL, \"used_gb\": $USED, \"free_gb\": $FREE, \"usage_percent\": $USAGE }"
    done < <(df -BG | grep '^/dev/' | grep -v '/boot')
}

# Function to convert bytes to human readable format
bytes_to_human() {
    local bytes=$1
    if (( bytes < 1024 )); then
        echo "${bytes} B"
    elif (( bytes < 1048576 )); then
        echo "$(awk "BEGIN {printf \"%.1f\", $bytes/1024}") KB"
    elif (( bytes < 1073741824 )); then
        echo "$(awk "BEGIN {printf \"%.1f\", $bytes/1048576}") MB"
    else
        echo "$(awk "BEGIN {printf \"%.1f\", $bytes/1073741824}") GB"
    fi
}

# Function to get network info with RX/TX bytes
get_network_info() {
    NETWORK_JSON=""
    for iface in $(ls /sys/class/net/ | grep -v lo); do
        # Check if interface is up
        STATE=$(cat /sys/class/net/$iface/operstate 2>/dev/null)
        if [[ "$STATE" == "up" ]]; then
            IP=$(ip addr show $iface | grep "inet " | awk '{print $2}' | cut -d/ -f1)
            RX_BYTES=$(cat /sys/class/net/$iface/statistics/rx_bytes)
            TX_BYTES=$(cat /sys/class/net/$iface/statistics/tx_bytes)
            RX_HUMAN=$(bytes_to_human $RX_BYTES)
            TX_HUMAN=$(bytes_to_human $TX_BYTES)

            if [[ "$IP" != "" ]]; then
                if [[ "$NETWORK_JSON" != "" ]]; then
                    NETWORK_JSON="$NETWORK_JSON,"
                fi
                NETWORK_JSON="$NETWORK_JSON
    { \"interface\": \"$iface\", \"ip\": \"$IP\", \"rx_bytes\": \"$RX_HUMAN\", \"tx_bytes\": \"$TX_HUMAN\" }"
            fi
        fi
    done
}

# Function to get service status
get_services_info() {
    SERVICES_JSON=""
    # List of services to monitor
    #SERVICES=("nginx" "mysql" "ssh" "docker" "apache2" "postgresql" "redis" "mongodb")
    SERVICES=("httpd" "sendmail")

    for service in "${SERVICES[@]}"; do
        if systemctl list-unit-files | grep -q "^${service}.service"; then
            STATUS=$(systemctl is-active $service 2>/dev/null)
            if [[ "$STATUS" == "active" ]]; then
                STATUS="running"
                UPTIME_SEC=$(systemctl show $service --property=ActiveEnterTimestamp | cut -d'=' -f2)
                if [[ "$UPTIME_SEC" != "" ]]; then
                    UPTIME_CALC=$(date -d "$UPTIME_SEC" +%s 2>/dev/null)
                    NOW=$(date +%s)
                    DIFF=$((NOW - UPTIME_CALC))
                    DAYS=$((DIFF / 86400))
                    HOURS=$(((DIFF % 86400) / 3600))
                    if [[ $DAYS -gt 0 ]]; then
                        UPTIME="${DAYS}d ${HOURS}h"
                    else
                        UPTIME="${HOURS}h"
                    fi
                else
                    UPTIME="-"
                fi
            else
                STATUS="failed"
                UPTIME="-"
            fi

            if [[ "$SERVICES_JSON" != "" ]]; then
                SERVICES_JSON="$SERVICES_JSON,"
            fi
            SERVICES_JSON="$SERVICES_JSON
    { \"name\": \"$service\", \"status\": \"$STATUS\", \"uptime\": \"$UPTIME\" }"
        fi
    done
}

# Function to get top processes
get_processes_info() {
    PROCESSES_JSON=""
    COUNT=0
    while read -r line; do
        PID=$(echo "$line" | awk '{print $2}')
        USER=$(echo "$line" | awk '{print $1}')
        CPU=$(echo "$line" | awk '{print $3}')
        MEM=$(echo "$line" | awk '{print $4}')
        COMMAND=$(echo "$line" | awk '{for(i=11;i<=NF;i++) printf $i" "; print ""}' | xargs)

        if [[ "$PROCESSES_JSON" != "" ]]; then
            PROCESSES_JSON="$PROCESSES_JSON,"
        fi
        PROCESSES_JSON="$PROCESSES_JSON
    { \"pid\": $PID, \"user\": \"$USER\", \"cpu\": $CPU, \"mem\": $MEM, \"command\": \"$COMMAND\" }"

        COUNT=$((COUNT + 1))
        if [[ $COUNT -ge 5 ]]; then
            break
        fi
    done < <(ps aux --sort=-%cpu | tail -n +2)
}

# Main function to collect all metrics
collect_metrics() {
    get_system_info
    get_cpu_info
    get_memory_info
    get_disk_info
    get_network_info
    get_services_info
    get_processes_info

    # Create JSON output
    cat << EOF
{
  "system": {
    "hostname": "$HOSTNAME",
    "os": "$OS",
    "kernel": "$KERNEL",
    "uptime": "$UPTIME"
  },
  "cpu": {
    "model": "$CPU_MODEL",
    "cores": $CPU_CORES,
    "usage_percent": $CPU_USAGE,
    "load_avg": [$LOAD_1, $LOAD_5, $LOAD_15]
  },
  "memory": {
    "total_mb": $MEMORY_TOTAL,
    "used_mb": $MEMORY_USED,
    "free_mb": $MEMORY_FREE,
    "cached_mb": $MEMORY_CACHED,
    "swap_total_mb": $SWAP_TOTAL,
    "swap_used_mb": $SWAP_USED
  },
  "disk": [$DISK_JSON
  ],
  "network": [$NETWORK_JSON
  ],
  "services": [$SERVICES_JSON
  ],
  "processes": [$PROCESSES_JSON
   ],
   "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF
}

# Run metrics collection
collect_metrics
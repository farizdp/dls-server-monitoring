import http.server
import socketserver
import subprocess
import json
import os
from urllib.parse import urlparse

PORT = 8080
SCRIPT_PATH = "/data/farizpra/monitor/system_status.sh"

class MonitorRequestHandler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        parsed_path = urlparse(self.path)
        
        if parsed_path.path == '/api/refresh':
            self.handle_refresh()
        else:
            self.send_error(404, "Endpoint not found")

    def handle_refresh(self):
        try:
            # Check if script exists (for better error messaging)
            if not os.path.exists(SCRIPT_PATH):
                # For development/local testing, we might not have the script. 
                # Log a warning but simulate success or return a specific error depending on preference.
                # Here, we'll return an error to be transparent, unless it's obviously a dev environment.
                print(f"Warning: Script not found at {SCRIPT_PATH}. Proceeding with simulated execution failure for safety.")
                # We will try to execute it anyway so the error bubbles up normally, 
                # or we can mock it. Let's try to execute to be true to the requirements.
                
            # Execute the bash script
            # capture_output=True allows us to read stdout/stderr if needed
            result = subprocess.run(
                ["/bin/bash", SCRIPT_PATH], 
                capture_output=True, 
                text=True
            )
            
            if result.returncode == 0:
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                response = {"status": "success", "message": "Script executed successfully", "output": result.stdout}
                self.wfile.write(json.dumps(response).encode('utf-8'))
            else:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                response = {"status": "error", "message": "Script execution failed", "error": result.stderr}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            response = {"status": "error", "message": str(e)}
            self.wfile.write(json.dumps(response).encode('utf-8'))

if __name__ == "__main__":
    # Ensure current directory is the working directory for serving static files
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    
    with socketserver.TCPServer(("", PORT), MonitorRequestHandler) as httpd:
        print(f"Serving at http://localhost:{PORT}")
        print(f"API endpoint available at http://localhost:{PORT}/api/refresh")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server...")
            httpd.server_close()

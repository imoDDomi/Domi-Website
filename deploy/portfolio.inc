index index.html;
server_tokens off;
autoindex off;

add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'" always;
add_header Referrer-Policy no-referrer always;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header X-DNS-Prefetch-Control off always;

location / {
    limit_except GET { deny all; }
    try_files $uri $uri/ =404;
}
location = /LICENSE { default_type text/plain; }
location ~ ^/(?:admin|api|content|scripts|tests|deploy|[.]) { return 404; }

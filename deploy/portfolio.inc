index index.html;
server_tokens off;
autoindex off;

add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'" always;
add_header Referrer-Policy no-referrer always;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header X-DNS-Prefetch-Control off always;

location ~ ^/(?:admin|api|content|scripts|tests|deploy|[.]) { return 404; }
# Keep HTML uncached so deploys immediately reference new content-hashed assets.
# Using expires (instead of add_header) preserves all security headers above.
location ~* \.html$ {
    limit_except GET { deny all; }
    expires -1;
    try_files $uri =404;
}
location ~* "^/assets/.+(?:\.[0-9a-f]{8}\.(?:css|js)|-[A-Za-z0-9_-]{8}\.woff2)$" {
    limit_except GET { deny all; }
    expires 1y;
    try_files $uri =404;
}
location = /LICENSE { default_type text/plain; }
location / {
    limit_except GET { deny all; }
    try_files $uri $uri/ =404;
}

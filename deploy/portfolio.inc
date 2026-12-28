index index.html;
server_tokens off;
autoindex off;

add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'" always;
add_header Referrer-Policy no-referrer always;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header X-DNS-Prefetch-Control off always;
add_header Cross-Origin-Opener-Policy same-origin always;

# Only serve the public build layout, even if an extra file reaches the volume.
if ($request_method !~ ^(GET|HEAD)$) { return 405; }
location = / {
    expires -1;
    try_files /index.html =404;
}
location ~ ^/(index|impressum|datenschutz)\.html$ {
    expires -1;
    try_files $uri =404;
}
# Using expires (instead of add_header) preserves all security headers above.
location ~ "^/assets/(?:(?:vendor/three\.module\.min|[a-z0-9-]+)\.[0-9a-f]{8}\.(?:css|js)|[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.woff2)$" {
    expires 1y;
    try_files $uri =404;
}
location ~ ^/(?:media/[a-z0-9-]+\.(?:webp|svg|png)|licenses/(?:three-MIT|manrope-OFL|jetbrains-mono-OFL)\.txt|robots\.txt)$ {
    try_files $uri =404;
}
location = /LICENSE { default_type text/plain; try_files $uri =404; }
location / { return 404; }

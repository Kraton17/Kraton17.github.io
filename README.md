# kraton17.github.io

Source of my personal site, served at https://kraton17.github.io

Static: no build step and no framework. Three.js and Lenis are vendored under
`vendor/` so the page loads no third-party script at runtime. `_headers` holds the
security headers for a Cloudflare deployment; GitHub Pages ignores that file, so
the Content-Security-Policy is also set as a meta element in each page.

Nishad Khobragade, Cardiff, UK.

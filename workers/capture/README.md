# Captador

O serviço Docker `capturer` lê fontes do tipo `stream` enquanto estão em execução.

O modo `device` corre no anfitrião, porque o contentor não vê a placa de som nem a entrada de linha:

```
CAPTURE_KINDS=device DOMAIN_URL=http://127.0.0.1:4000 CAPTURE_TOKEN=registosom-capture-local python -m capture.main
```

Executar a partir de `workers/capture`, com FFmpeg instalado. No Windows, `CAPTURE_DEVICE_FORMAT` vale `dshow` por omissão. O localizador da fonte é o nome do dispositivo.

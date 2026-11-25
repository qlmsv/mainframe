// Opened from Telegram as the Mini App: go straight to the owner's dashboard.
if (/tgWebAppData|tgWebAppVersion/.test(location.hash)) location.replace('/app' + location.search + location.hash);

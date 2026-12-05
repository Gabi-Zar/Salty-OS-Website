import { initPack } from "./common/archive.js";
import { initLangSwitcher } from "./common/lang-switcher.js";
import { initIndex } from "./routes/index.js";
import { initBrowse } from "./routes/browse.js";
import { initPackage } from "./routes/package.js";
import { initAccountPopup } from "./common/account-popup.js";
import { initInstall } from "./routes/install.js";

import "./common/icons.js";

initLangSwitcher();

async function startup() {
    await initPack();
    initAccountPopup();

    if (document.getElementById("latest-themes-grid")) {
        await initIndex();
    }

    if (document.getElementById("browse-grid")) {
        await initBrowse();
    }

    if (document.getElementById("package")) {
        initPackage();
    }

    if (window.location.pathname.includes("install")) {
        await initInstall();
    }
}

startup();

# Tishina

## Creator's manifesto

Created by Tishina-OS Project.

Tishina is built on the belief that privacy, personal agency, and quiet should
be the default. It aims to give people tools that respect their attention and
put control of their digital lives back in their hands.

## Run the web app locally

From `project/`, install dependencies and start the web app:

```bash
npm ci
npm run dev
```

Search works without Docker: when local SearXNG is unavailable, the browser
sends the search to DuckDuckGo over HTTPS and DuckDuckGo's privacy policy
applies. DuckDuckGo does not list a Serbian region, so Serbian uses its
unrestricted region setting.

To optionally run a local SearXNG, prepare its secret and start the service:

```bash
npm run prepare-search
docker compose up -d
```

The gateway permits requests from the published GitHub Pages and custom-domain
origins. GitHub Pages shares its origin with other projects under github.io, so
other pages on that origin can also access the local gateway while it is running.

Open the local URL printed by Vite (normally `http://localhost:5173`). The app
asks for an interface language on first use; the selection is saved in this
browser. Image and video previews are not fetched automatically, to avoid
exposing search-result URLs through a local proxy.

🛡️ Tishina OS v1.0 — Privacy-First OS, Ad-Free Search & Encrypted P2P Messenger

Author / Създател: Tishina-OS Project

🇬🇧 English — Installation & Detailed User Guide


1. Overview

Tishina OS is an open-source privacy-first software ecosystem built around three core principles:
• Zero Telemetry & Tracking: Background data collection, profiling, and advertising IDs are disabled by default.
• Ad-Free Search: Built-in private web search without sponsored ads, tracking cookies, or search history profiling.
• Serverless Encrypted P2P Messenger: Direct peer-to-peer encrypted communication without central servers, phone numbers, or email registration.

2. System Requirements

• Processor: 64-bit dual-core CPU or newer (x86_64)
• Memory (RAM): Minimum 4 GB (8 GB recommended)
• Storage: Minimum 20 GB free disk space (or 8 GB+ USB flash drive for live/bootable deployment)
• Network: Standard Wi-Fi or Ethernet connection

3. How to Install & Launch


Method A: Virtual Machine (Recommended for Safe & Quick Testing)

1. Download the official Tishina OS v1.0 release package from the Releases section on the right side of this GitHub page.
2. Open VirtualBox, VMware Workstation/Player, or QEMU.
3. Create a new 64-bit Linux virtual machine and allocate at least 4 GB RAM and 20 GB virtual storage.
4. In the VM settings (Storage), mount the downloaded Tishina OS ISO/image file to the virtual optical drive.
5. Start the virtual machine and follow the on-screen setup prompts.

Method B: Bootable USB Flash Drive (Bare-Metal Installation)

1. Download the Tishina OS v1.0 image from Releases and verify its SHA-256 checksum if provided.
2. Insert an empty USB flash drive (8 GB or larger) into your PC (all existing data on the USB drive will be erased).
3. Open Rufus (on Windows) or BalenaEtcher (on Windows/Linux/macOS).
4. Select the Tishina OS image file, select your USB drive, and click Start / Flash.
5. Restart your computer and press your motherboard's Boot Menu key (F12, F8, F2, or Esc) during startup.
6. Select your USB flash drive from the boot list to launch Tishina OS.

4. Detailed Step-by-Step Usage


Step 1: Initial Startup & Network Setup

1. Upon booting into the desktop environment, verify that your system runs with telemetry and background trackers turned off.
2. Click the Network icon in the system tray to connect to your Wi-Fi or wired Ethernet network.
3. For maximum privacy on public networks, verify that your firewall is active before browsing.

Step 2: Using Ad-Free Search

1. Open the Ad-Free Search module from the main application launcher.
2. Enter your search keywords in the search bar and press Enter.
3. Browse results cleanly with zero sponsored ads, zero third-party tracking scripts, and no persistent search cookies.
4. When you close the search window, temporary session cache is automatically cleared.

Step 3: Using the Encrypted P2P Messenger

1. Launch Tishina P2P Messenger from the application menu.
2. On first launch, the application generates a local cryptographic keypair on your device and displays your unique Peer ID. No phone number, email address, or account sign-up is required.
3. Connecting with a Contact:
	• Click Copy Peer ID and send your ID to your trusted contact through any secure channel.
	• Alternatively, paste your contact's Peer ID into the Add Peer / Connect field and click Connect.
4. Encrypted Messaging:
	• Once both peers are online, a direct peer-to-peer encrypted tunnel is established without passing messages through a central server.
	• Type your message and press Send — all communication is encrypted end-to-end between the two devices.

Step 4: Clean Shutdown

• Always power off via System Menu -> Shut Down so temporary RAM data is cleanly wiped before powering down.

🇧🇬 Български — Начин на инсталация и подробно ръководство за работа


1. Общ преглед

Tishina OS е проект с отворен код за дигитална поверителност, изграден върху три основни стълба:
• Нулева телеметрия и проследяване: Всички услуги за събиране на данни, профилиране и рекламни идентификатори са изключени по подразбиране.
• Търсене без реклами (Ad-Free Search): Вградена търсачка без платени рекламни банери, проследяващи бисквитки и записване на историята на търсенията.
• Криптиран P2P месинджър без сървъри: Директна криптирана връзка между двама потребители (Peer-to-Peer), без централни сървъри и без регистрация с телефон или имейл.

2. Системни изисквания

• Процесор: 64-битов двуядрен процесор или по-нов (x86_64)
• Оперативна памет (RAM): Минимум 4 GB (препоръчително 8 GB)
• Дисково пространство: Минимум 20 GB свободно място (или USB флашка 8 GB+ за стартиране от USB)
• Мрежа: Стандартна Wi-Fi или кабелна (Ethernet) връзка

3. Как се инсталира и стартира


Вариант А: Във виртуална машина (Препоръчително за бърз и безопасен тест)

1. Изтеглете официалния пакет Tishina OS v1.0 от секцията Releases вдясно на тази страница в GitHub.
2. Отворете VirtualBox, VMware Workstation/Player или QEMU.
3. Създайте нова 64-bit Linux виртуална машина с поне 4 GB RAM и 20 GB виртуален диск.
4. В настройките на виртуалната машина (Storage) заредете изтегления ISO/образ файл на Tishina OS във виртуалното оптично устройство.
5. Стартирайте виртуалната машина и следвайте инструкциите на екрана.

Вариант Б: Чрез стартираща USB флашка (На реален компютър)

1. Изтеглете образа Tishina OS v1.0 от Releases.
2. Поставете празна USB флашка (8 GB или по-голяма) в компютъра (всички налични файлове на флашката ще бъдат изтрити).
3. Стартирайте Rufus (за Windows) или BalenaEtcher (за Windows/Linux/macOS).
4. Изберете файла на Tishina OS, изберете вашата USB флашка и натиснете Start / Flash.
5. Рестартирайте компютъра и при включване натиснете клавиша за избор на стартиращо устройство (Boot Menu — обикновено F12, F8, F2 или Esc).
6. Изберете USB флашката от списъка, за да заредите Tishina OS.

4. Подробно ръководство за работа (стъпка по стъпка)


Стъпка 1: Първоначално стартиране и свързване към мрежа

1. След зареждане на работната среда системата стартира в защитен режим без телеметрия и фоново следене.
2. Щракнете върху иконата за мрежа в системната лента, за да се свържете към вашия Wi-Fi или кабелен интернет.
3. При работа в обществени мрежи се уверете, че защитната стена е активна, преди да отваряте сайтове.

Стъпка 2: Работа с търсачката без реклами (Ad-Free Search)

1. Отворете модула Ad-Free Search от главното меню с приложения.
2. Въведете ключови думи или въпрос в полето за търсене и натиснете Enter.
3. Преглеждайте резултатите чисто — без рекламни карета, без скриптове за проследяване и без рекламни бисквитки.
4. При затваряне на прозореца временният кеш от сесията се изтрива автоматично.

Стъпка 3: Работа с криптирания P2P месинджър

1. Стартирайте Tishina P2P Messenger от менюто с приложения.
2. При първото пускане програмата генерира локална криптографска двойка ключове директно на вашето устройство и показва вашия уникален Peer ID. Не се изисква телефонен номер, имейл или регистрация.
3. Свързване със събеседник:
	• Натиснете Copy Peer ID и изпратете вашия идентификатор на доверен контакт по сигурен канал.
	• Или поставете получения от него Peer ID в полето Добави контакт / Свържи се (Add Peer / Connect) и натиснете Connect.
4. Криптирана комуникация:
	• Когато и двете устройства са онлайн, се изгражда директен криптиран тунел между тях без преминаване през централен сървър.
	• Напишете съобщението си и натиснете Изпрати (Send) — целият обмен е криптиран от край до край между двете устройства.

Стъпка 4: Безопасно изключване

• Винаги изключвайте системата от Меню -> Изключване (Shut Down), за да се изчистят напълно временните данни в оперативната памет.

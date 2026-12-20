import {
  currentOwnerScope,
  pendingGuestTransfer,
  consumeGuestTransfer,
} from "./native-account-scope.mjs";
const text = {
  en: [
    "Private account",
    "Display name",
    "Profile photo (PNG/JPEG/WebP)",
    "Save profile",
    "Account projects",
    "Open",
    "Delete",
    "No saved account projects.",
    "Saved in your private account.",
    "Import guest project as a browser copy",
    "Import before closing this tab; this pending copy is document-only.",
    "Save project",
    "Project name",
    "Choose a destination",
    "Save in this browser (recovery draft)",
    "Save on this device…",
    "Download a file",
    "Save in my account",
    "Cancel",
    "Save",
    "Your browser download settings determine the destination when a native file chooser is unavailable.",
    "Saved in this browser.",
    "File written and closed.",
    "Download requested; check browser downloads.",
  ],
  de: [
    "Privates Konto",
    "Anzeigename",
    "Profilfoto (PNG/JPEG/WebP)",
    "Profil speichern",
    "Kontoprojekte",
    "Öffnen",
    "Löschen",
    "Keine gespeicherten Kontoprojekte.",
    "Im privaten Konto gespeichert.",
    "Gastprojekt als Browserkopie importieren",
    "Vor dem Schließen dieses Tabs importieren; diese ausstehende Kopie bleibt nur in diesem Dokument.",
    "Projekt speichern",
    "Projektname",
    "Speicherziel wählen",
    "In diesem Browser speichern (Wiederherstellungsentwurf)",
    "Auf diesem Gerät speichern…",
    "Datei herunterladen",
    "In meinem Konto speichern",
    "Abbrechen",
    "Speichern",
    "Ohne native Dateiauswahl bestimmen die Download-Einstellungen des Browsers den Zielordner.",
    "In diesem Browser gespeichert.",
    "Datei geschrieben und geschlossen.",
    "Download angefordert; Browser-Downloads prüfen.",
  ],
  yo: [
    "Àkọọlẹ àdáni",
    "Orúkọ ìfihàn",
    "Fọ́tò àkọọlẹ (PNG/JPEG/WebP)",
    "Fi àkọọlẹ pamọ́",
    "Àwọn iṣẹ́ àkọọlẹ",
    "Ṣí",
    "Pa rẹ́",
    "Kò sí iṣẹ́ nínú àkọọlẹ.",
    "A fi pamọ́ sínú àkọọlẹ àdáni rẹ.",
    "Gbé iṣẹ́ àlejò wọlé gẹ́gẹ́ bí ẹ̀dà aṣàwákiri",
    "Gbé ẹ̀dà yìí wọlé kí o tó pa táàbù yìí; ó wà nínú ìwé yìí nìkan.",
    "Fi iṣẹ́ pamọ́",
    "Orúkọ iṣẹ́",
    "Yan ibi ìpamọ́",
    "Fi pamọ́ nínú aṣàwákiri yìí (ẹ̀dà ìmúpadà)",
    "Fi pamọ́ sí ẹ̀rọ yìí…",
    "Gba fáìlì sí ẹ̀rọ",
    "Fi pamọ́ sínú àkọọlẹ mi",
    "Fagilé",
    "Fi pamọ́",
    "Bí àṣàyàn fáìlì ẹ̀rọ kò bá sí, ètò gbígbà fáìlì aṣàwákiri ni yóò yan ibi ìpamọ́.",
    "A fi pamọ́ nínú aṣàwákiri yìí.",
    "A kọ fáìlì, a sì ti pa á.",
    "A ti béèrè gbígbà fáìlì; ṣàyẹ̀wò àwọn fáìlì tí o gbà.",
  ],
  pcm: [
    "Private account",
    "Display name",
    "Profile photo (PNG/JPEG/WebP)",
    "Save profile",
    "Account projects",
    "Open",
    "Delete",
    "No project save for account yet.",
    "Saved for your private account.",
    "Import guest project as browser copy",
    "Import before you close this tab; this pending copy dey only for this document.",
    "Save project",
    "Project name",
    "Choose where to save",
    "Save inside this browser (recovery draft)",
    "Save for this device…",
    "Download a file",
    "Save for my account",
    "Cancel",
    "Save",
    "If native file chooser no dey available, browser download settings go choose the folder.",
    "Saved inside this browser.",
    "File don write and close.",
    "Download don start; check browser downloads.",
  ],
};
const refreshLabels = {
  en: "Refresh account projects",
  de: "Kontoprojekte aktualisieren",
  yo: "Ṣe àtúnṣe àkójọ iṣẹ́ àkọọlẹ",
  pcm: "Refresh account projects",
};
const locale = () => document.documentElement.lang;
const words = () => text[locale()] || text.en;
const api = () => window.AdigunCADWorkspace;
function element(tag, value, attrs = {}) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  return node;
}
function label(caption, input, index) {
  input.setAttribute("aria-label", caption);
  if (index !== undefined) input.dataset.accountLabelIndex = String(index);
  const row = element("label");
  row.append(
    element(
      "span",
      caption,
      index === undefined ? {} : { "data-account-text": String(index) },
    ),
    input,
  );
  return row;
}
async function photoPixels(file, owner) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 2 * 1024 * 1024
  )
    throw Error("Choose a PNG/JPEG/WebP under 2MiB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (!owner.active) throw Error("Account workspace changed");
    if (
      !bitmap.width ||
      !bitmap.height ||
      bitmap.width > 8192 ||
      bitmap.height > 8192
    )
      throw Error("Image dimensions exceed the supported limit.");
    const scale = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height)),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/png");
    if (!owner.active || image.length > 350000)
      throw Error("Photo could not be stored for this account.");
    return image;
  } finally {
    bitmap.close();
  }
}
function download(saved) {
  const url = URL.createObjectURL(
      new Blob([saved.serialized], { type: "application/json" }),
    ),
    a = element("a", "", { href: url, download: saved.fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function mountPrivateWorkspace({
  container,
  accountButton,
  request,
  identity,
  verifySession,
  closeAccount,
}) {
  let cloudTarget = null,
    profileOwner = null,
    profileBusy = false,
    refreshProjects = null;
  const saveDialog = element("dialog", "", {
    class: "product-save",
    "aria-label": words()[11],
  });
  document.body.append(saveDialog);
  const status = element("p", "", { role: "status" });
  let guestHost = null;
  function headerPhoto(photo, owner) {
    accountButton.querySelector("img")?.remove();
    const svg = accountButton.querySelector("svg");
    if (svg) svg.style.display = photo && owner.active ? "none" : "";
    if (photo && owner.active) {
      const img = element("img", "", {
        src: photo,
        alt: "",
        width: "24",
        height: "24",
      });
      accountButton.prepend(img);
    }
  }
  function guest(owner) {
    if (!guestHost || !owner.active) return;
    guestHost.replaceChildren();
    const pending = pendingGuestTransfer(owner);
    if (!pending) return;
    guestHost.append(
      element("p", pending.document.project),
      element("p", words()[10]),
    );
    const button = element("button", words()[9], { type: "button" });
    button.onclick = () =>
      void run(owner, async () => {
        if (pendingGuestTransfer(owner)?.token !== pending.token)
          throw Error("Guest draft no longer belongs to this account");
        const copy = window.AdigunCADEngine.copyExampleProject(
            pending.document,
            "guest-copy-" + crypto.randomUUID(),
            ("Copy of " + pending.document.project).slice(0, 80),
          ),
          serialized = window.AdigunCADEngine.serializeProject(copy);
        api().saveBrowser(serialized, owner.instance);
        consumeGuestTransfer(owner, pending.token);
        api().open(serialized, owner.instance);
        cloudTarget = null;
        guest(owner);
        closeAccount();
        api().message(words()[21], owner.instance);
      });
    guestHost.append(button);
  }
  async function run(owner, operation) {
    if (profileBusy || !owner.active) return;
    profileBusy = true;
    container.setAttribute("aria-busy", "true");
    const buttons = [...container.querySelectorAll("button")].map((button) => ({
      button,
      disabled: button.disabled,
    }));
    for (const item of buttons) item.button.disabled = true;
    status.textContent =
      {
        en: "Working…",
        de: "Wird bearbeitet…",
        yo: "Ó ń ṣiṣẹ́…",
        pcm: "E dey work…",
      }[locale()] || "Working…";
    let failed = false;
    try {
      await operation();
    } catch (e) {
      failed = true;
      if (owner.active) status.textContent = e.message;
    } finally {
      if (owner.active) {
        profileBusy = false;
        container.removeAttribute("aria-busy");
        for (const item of buttons)
          if (item.button.isConnected) item.button.disabled = item.disabled;
        if (!failed) status.textContent = "";
      }
    }
  }
  async function refresh() {
    const owner = currentOwnerScope();
    if (profileOwner !== owner) cloudTarget = null;
    profileOwner = owner;
    profileBusy = false;
    container.replaceChildren();
    container.hidden = !owner.userId;
    headerPhoto(null, owner);
    if (!owner.userId) return;
    const t = words(),
      name = element("input", "", { maxlength: "100", required: "" }),
      file = element("input", "", {
        type: "file",
        accept: "image/png,image/jpeg,image/webp",
      }),
      save = element("button", t[3], {
        type: "button",
        "data-account-text": "3",
      }),
      photo = element("img", "", { alt: "", width: "64", height: "64" }),
      list = element("ul"),
      profileStatus = element("p", "", { role: "status" });
    name.disabled = file.disabled = save.disabled = true;
    photo.hidden = true;
    let profile = null,
      avatar = null;
    guestHost = element("div");
    container.append(
      element("h3", t[0], { "data-account-text": "0" }),
      label(t[1], name, 1),
      label(t[2], file, 2),
      photo,
      save,
      profileStatus,
      guestHost,
      element("h3", t[4], { "data-account-text": "4" }),
      list,
      status,
    );
    guest(owner);
    let listRevision = 0;
    async function projects() {
      const revision = ++listRevision;
      const result = await request("project-list", {}, owner);
      if (!owner.active || revision !== listRevision) return;
      list.replaceChildren();
      for (const row of result.projects) {
        const item = element("li"),
          open = element("button", t[5], {
            type: "button",
            "data-account-text": "5",
          }),
          remove = element("button", t[6], {
            type: "button",
            "data-account-text": "6",
          });
        item.append(element("strong", row.name), open, remove);
        open.onclick = () =>
          void run(owner, async () => {
            const result = await request("project-read", { id: row.id }, owner),
              record = result.project,
              parsed = window.AdigunCADEngine.parseProject(
                JSON.stringify(record.document),
              );
            if (!parsed.valid || parsed.project.projectModel?.id !== record.id)
              throw Error("Invalid native account project");
            api().open(JSON.stringify(parsed.project), owner.instance);
            cloudTarget = {
              id: record.id,
              revision: record.revision,
              owner: owner.instance,
            };
            closeAccount();
          });
        remove.onclick = () =>
          void run(owner, async () => {
            if (!confirm(t[6] + " " + row.name + "?")) return;
            await request(
              "project-delete",
              { id: row.id, expectedRevision: row.revision },
              owner,
            );
            if (!owner.active) return;
            if (cloudTarget?.id === row.id) cloudTarget = null;
            await projects();
          });
        list.append(item);
      }
      if (!result.projects.length)
        list.append(element("li", t[7], { "data-account-text": "7" }));
    }
    const refreshButton = element(
      "button",
      refreshLabels[locale()] || refreshLabels.en,
      { type: "button", "data-project-refresh": "" },
    );
    refreshButton.onclick = () => void run(owner, projects);
    list.before(refreshButton);
    refreshProjects = projects;
    try {
      const result = await request("profile-read", {}, owner);
      if (!owner.active) return;
      profile = result.profile;
      name.value = profile?.displayName || "";
      avatar = profile?.avatar || null;
      photo.hidden = !avatar;
      if (avatar) photo.src = avatar;
      headerPhoto(avatar, owner);
      name.disabled = file.disabled = save.disabled = false;
      await projects();
    } catch (e) {
      if (owner.active) profileStatus.textContent = e.message;
    }
    file.onchange = () => {
      const selected = file.files?.[0];
      file.value = "";
      if (!selected) return;
      void run(owner, async () => {
        avatar = await photoPixels(selected, owner);
        if (owner.active) {
          photo.src = avatar;
          photo.hidden = false;
        }
      });
    };
    save.onclick = () =>
      void run(owner, async () => {
        if (!name.value.trim()) throw Error("Enter a display name");
        const result = await request(
          "profile-save",
          {
            displayName: name.value.trim(),
            avatar,
            expectedRevision: profile?.revision ?? null,
          },
          owner,
        );
        if (!owner.active) return;
        profile = result.profile;
        headerPhoto(profile.avatar, owner);
        profileStatus.textContent = t[8];
      });
  }
  window.addEventListener("adigun-cad-owner-changed", () => {
    cloudTarget = null;
    profileOwner = null;
    refreshProjects = null;
    container.replaceChildren();
    container.hidden = true;
    guestHost = null;
    status.textContent = "";
    saveDialog.close();
    saveDialog.replaceChildren();
    headerPhoto(null, currentOwnerScope());
    void refresh();
  });
  window.addEventListener("adigun-cad-guest-transfer-ready", () => {
    if (profileOwner?.active) guest(profileOwner);
  });
  window.addEventListener("adigun-cad-project-opened", () => {
    cloudTarget = null;
  });
  document.querySelector("#cadLanguage")?.addEventListener("change", () => {
    for (const node of container.querySelectorAll("[data-account-text]"))
      node.textContent = words()[Number(node.dataset.accountText)];
    for (const input of container.querySelectorAll(
      "[data-account-label-index]",
    ))
      input.setAttribute(
        "aria-label",
        words()[Number(input.dataset.accountLabelIndex)],
      );
    const refresh = container.querySelector("[data-project-refresh]");
    if (refresh)
      refresh.textContent = refreshLabels[locale()] || refreshLabels.en;
    if (profileOwner?.active) guest(profileOwner);
  });
  window.AdigunCADAccountSaving = Object.freeze({
    open(forceFile = false) {
      const owner = currentOwnerScope();
      if (!api().capture()) {
        api().message(
          "Create or open a native project before saving.",
          owner.instance,
        );
        return;
      }
      const t = words();
      saveDialog.replaceChildren();
      saveDialog.setAttribute("aria-label", t[11]);
      saveDialog.lang = locale();
      const form = element("form"),
        name = element("input", "", { required: "", maxlength: "80" }),
        destination = element("select", "", { required: "" }),
        save = element("button", t[19], { type: "submit" }),
        cancel = element("button", t[18], { type: "button" }),
        feedback = element("p", "", { role: "status" });
      const currentDocument = JSON.parse(api().capture());
      name.value = currentDocument.project;
      for (const [value, title] of [
        ["", "—"],
        ["browser", t[14]],
        [
          "file",
          typeof window.showSaveFilePicker === "function" ? t[15] : t[16],
        ],
        ["cloud", t[17]],
      ]) {
        const option = element("option", title, { value });
        option.disabled =
          value === "cloud" &&
          (!owner.userId || !currentDocument.projectModel?.id);
        destination.append(option);
      }
      destination.value = forceFile ? "file" : "";
      const fileHelp = element("p", t[20]);
      fileHelp.hidden =
        destination.value !== "file" ||
        typeof window.showSaveFilePicker === "function";
      destination.onchange = () => {
        fileHelp.hidden =
          destination.value !== "file" ||
          typeof window.showSaveFilePicker === "function";
      };
      form.append(
        element("h2", t[11]),
        label(t[12], name),
        label(t[13], destination),
        fileHelp,
        feedback,
        cancel,
        save,
      );
      saveDialog.append(form);
      let busy = false;
      cancel.onclick = () => {
        if (!busy) saveDialog.close();
      };
      form.onsubmit = (event) => {
        event.preventDefault();
        if (busy || !destination.value) return;
        let saved, picked;
        try {
          saved = api().prepareNamedSave(name.value);
          if (
            destination.value === "file" &&
            typeof window.showSaveFilePicker === "function"
          )
            picked = window.showSaveFilePicker({
              suggestedName: saved.fileName,
              types: [
                {
                  description: "AdigunAiAutoCad native project",
                  accept: { "application/json": [".adigun.json"] },
                },
              ],
            });
        } catch (e) {
          feedback.textContent = e.message;
          return;
        }
        busy = true;
        save.disabled =
          cancel.disabled =
          name.disabled =
          destination.disabled =
            true;
        void (async () => {
          try {
            let message,
              cloudRevision,
              durable = true;
            if (!owner.active) throw Error("Account workspace changed");
            if (destination.value === "browser") {
              api().saveBrowser(saved.serialized, owner.instance);
              message = t[21];
            } else if (destination.value === "cloud") {
              if (!saved.id)
                throw Error(
                  "Create a native project before using account storage",
                );
              const result = await request(
                "project-save",
                {
                  id: saved.id,
                  document: saved.document,
                  expectedRevision:
                    cloudTarget?.owner === owner.instance &&
                    cloudTarget.id === saved.id
                      ? cloudTarget.revision
                      : null,
                },
                owner,
              );
              cloudRevision = result.project.revision;
              message = t[8];
            } else {
              const handle = picked ? await picked : null;
              if (!owner.active) throw Error("Account workspace changed");
              if (owner.userId) await verifySession(owner);
              if (api().revision() !== saved.revision)
                throw Error("Project changed while saving");
              if (handle) {
                const writable = await handle.createWritable();
                if (!owner.active) throw Error("Account workspace changed");
                await writable.write(saved.serialized);
                await writable.close();
                if (!owner.active) throw Error("Account workspace changed");
                message = t[22];
              } else {
                download(saved);
                message = t[23];
                durable = false;
              }
            }
            api().acknowledgeSave(saved, owner.instance, durable);
            if (cloudRevision !== undefined)
              cloudTarget = {
                id: saved.id,
                revision: cloudRevision,
                owner: owner.instance,
              };
            api().message(message, owner.instance);
            saveDialog.close();
            if (destination.value === "cloud" && refreshProjects)
              void refreshProjects();
          } catch (e) {
            if (owner.active && e.name !== "AbortError")
              feedback.textContent = e.message;
          } finally {
            if (owner.active) {
              busy = false;
              save.disabled =
                cancel.disabled =
                name.disabled =
                destination.disabled =
                  false;
            }
          }
        })();
      };
      saveDialog.oncancel = (e) => {
        if (busy) e.preventDefault();
      };
      saveDialog.showModal();
      name.focus();
    },
  });
  void refresh();
}

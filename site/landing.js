/* Landing extras: swap the example campaign for the visitor's own campaign
   when one exists, and surface the last tool they had open. */

(() => {
  "use strict";

  const TOOLS = {
    campaign: ["the campaign", "campaign.html"],
    compendium: ["the compendium", "toolkit.html"],
    encounter: ["the encounter builder", "encounter.html"],
    runner: ["the table runner", "runner.html"],
    sound: ["the sound hub", "sound.html"],
  };

  function sessionCard(session, index) {
    const li = document.createElement("li");
    li.className = "ledger-session";
    if (session.status === "next") li.classList.add("is-next");
    const num = document.createElement("span");
    num.className = "ledger-num";
    num.textContent = `Session ${String(index + 1).padStart(2, "0")} —`;
    const title = document.createElement("span");
    title.className = "ledger-title";
    title.textContent = session.title;
    const scene = document.createElement("span");
    scene.className = "ledger-scene";
    scene.textContent = session.sceneTitle || "No scene yet";
    const state = document.createElement("span");
    state.className = "ledger-state";
    state.textContent = session.status;
    li.append(num, title, scene, state);
    return li;
  }

  function hydrateCampaign() {
    if (!window.CampaignState) return;
    const store = window.CampaignState.readStore();
    const campaign = window.CampaignState.read();
    if (!campaign) return;

    const count = store ? store.campaigns.length : 1;
    const note = document.getElementById("ledger-note");
    const strip = document.getElementById("ledger-strip");
    const link = document.getElementById("campaign-link");
    if (note) {
      note.textContent =
        count > 1 ? `Your campaigns · ${count} saved here` : "Your campaign · local table state";
    }
    if (link) link.textContent = count > 1 ? "Open your campaigns →" : "Open your campaign →";

    if (strip) {
      strip.replaceChildren();
      campaign.sessions.slice(0, 5).forEach((session, index) => {
        strip.append(sessionCard(session, index));
      });
      if (campaign.sessions.length > 5) {
        const more = document.createElement("li");
        more.className = "ledger-session";
        more.innerHTML = `<span class="ledger-num">Also</span><span class="ledger-title"></span><span class="ledger-scene">Open the campaign</span><span class="ledger-state">+ more</span>`;
        more.querySelector(".ledger-title").textContent = `+${campaign.sessions.length - 5} more`;
        strip.append(more);
      }
      if (!campaign.sessions.length) {
        const empty = document.createElement("li");
        empty.className = "ledger-session";
        empty.innerHTML = `<span class="ledger-num">Start</span><span class="ledger-title">No sessions yet</span><span class="ledger-scene">Add the first one</span><span class="ledger-state">open</span>`;
        strip.append(empty);
      }
    }

    const table = window.TableState ? window.TableState.read() : null;
    const next = campaign.sessions.find((session) => session.status === "next") || campaign.sessions[0];
    const rows = document.getElementById("resume-rows");
    if (rows) {
      rows.replaceChildren();
      const add = (term, value, href) => {
        const div = document.createElement("div");
        const dt = document.createElement("dt");
        dt.textContent = term;
        const dd = document.createElement("dd");
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          a.textContent = value;
          dd.append(a);
        } else {
          dd.textContent = value;
        }
        div.append(dt, dd);
        rows.append(div);
      };
      const sceneTitle = table && table.scene ? table.scene.title : next ? next.sceneTitle : "";
      add("Next", next ? next.title : "Add a session");
      add("Scene", sceneTitle || "No scene yet");
      add("Encounter", next && next.encounter ? "Linked" : "Not yet");
      const tool = table && table.lastTool ? TOOLS[table.lastTool] : null;
      if (tool) add("Last tool", `Back to ${tool[0]}`, tool[1]);
      else add("Resume", "Pick up the thread", "campaign.html");
    }

    const resumeNote = document.getElementById("resume-note");
    if (resumeNote) {
      resumeNote.textContent =
        "Stored in this browser. Add a sync code on the campaign page to carry it to every device.";
    }
  }

  function init() {
    hydrateCampaign();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();

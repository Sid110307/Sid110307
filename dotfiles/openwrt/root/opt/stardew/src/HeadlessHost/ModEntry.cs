using HarmonyLib;
using StardewModdingAPI;
using StardewModdingAPI.Events;
using StardewValley;
using StardewValley.Menus;

namespace HeadlessHost
{
    public class Config
    {
        public string SaveName { get; set; } = "";
        public bool FreezeTime { get; set; } = true;
        public int StartDelayTicks { get; set; } = 180;
        public bool RenderEnabled { get; set; } = false;
    }

    public class ModEntry : Mod
    {
        private static ModEntry instance;
        private Config cfg;
        private bool? forced;
        private bool loadStarted;
        private bool loggedSleep;
        private bool sleepStarted;

        private bool Frozen => Game1.otherFarmers.Count == 0 ? cfg.FreezeTime : forced ?? false;
        private int titleTicks;

        public override void Entry(IModHelper helper)
        {
            instance = this;
            cfg = helper.ReadConfig<Config>();
            try
            {
                new Harmony(ModManifest.UniqueID).Patch(
                    AccessTools.Method(typeof(Multiplayer), "receiveChatMessage"),
                    postfix: new HarmonyMethod(typeof(ModEntry), nameof(ChatPostfix)));
            }
            catch (System.Exception ex) { Monitor.Log("Chat commands disabled: " + ex.Message, LogLevel.Warn); }
            helper.Events.GameLoop.UpdateTicking += OnUpdateTicking;
            helper.Events.GameLoop.UpdateTicked += OnUpdateTicked;
            helper.ConsoleCommands.Add("server_status", "Show in-game time, date and players online.", (name, args) =>
            {
                if (!Context.IsWorldReady) { Monitor.Log("No world loaded yet.", LogLevel.Info); return; }
                var names = string.Join(", ", System.Linq.Enumerable.Select(Game1.getOnlineFarmers(), f => f.Name));
                Monitor.Log($"{Game1.currentSeason} {Game1.dayOfMonth} Y{Game1.year}, time {Game1.timeOfDay}, freeze {(Frozen ? "ON" : "OFF")}{(forced.HasValue ? " (forced)" : " (auto)")}, online: {names}", LogLevel.Info);
            });
            helper.ConsoleCommands.Add("server_freeze", "Force time frozen or running, or go back to automatic (frozen only while nobody has joined). Usage: server_freeze [on|off|auto]", (name, args) =>
            {
                var a = args.Length > 0 ? args[0].ToLowerInvariant() : "auto";
                forced = a is "on" or "1" or "true" ? true : a is "off" or "0" or "false" ? false : (bool?)null;
                Monitor.Log($"Time freeze is {(forced.HasValue ? (forced.Value ? "forced ON" : "forced OFF") : "automatic")}.", LogLevel.Info);
            });
        }

        public static void ChatPostfix(Farmer sourceFarmer, string message)
        {
            try { instance.OnChat(sourceFarmer, message); }
            catch (System.Exception ex) { instance.Monitor.Log(ex.ToString(), LogLevel.Warn); }
        }

        private void OnChat(Farmer who, string text)
        {
            if (!Context.IsWorldReady || who == null || who.UniqueMultiplayerID == Game1.player.UniqueMultiplayerID) return;
            text = text?.Trim();
            if (string.IsNullOrEmpty(text) || text[0] != '!') return;
            var parts = text.Substring(1).Split(' ', System.StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return;
            var arg = parts.Length > 1 ? parts[1].ToLowerInvariant() : "";
            string reply;
            switch (parts[0].ToLowerInvariant())
            {
                case "freeze":
                    if (arg is "on" or "1") forced = true;
                    else if (arg is "off" or "0") forced = false;
                    else if (arg == "auto") forced = null;
                    else forced = !Frozen;
                    reply = forced.HasValue ? (forced.Value ? "Time is frozen for everyone." : "Time is running.") : "Time freeze is automatic.";
                    Monitor.Log($"{who.Name} set freeze: {reply}", LogLevel.Info);
                    break;
                case "status":
                    reply = $"{Game1.currentSeason} {Game1.dayOfMonth}, time {Game1.timeOfDay}, freeze {(Frozen ? "on" : "off")}.";
                    break;
                default:
                    reply = "Commands: !freeze [on|off|auto], !status";
                    break;
            }
            Game1.Multiplayer.sendChatMessage(LocalizedContentManager.LanguageCode.en, reply, who.UniqueMultiplayerID);
        }

        private void OnUpdateTicking(object sender, UpdateTickingEventArgs e)
        {
            // Drop the override once everyone has left, so days can never roll on an empty farm.
            if (Context.IsWorldReady && Game1.otherFarmers.Count == 0)
                forced = null;
            if (Context.IsWorldReady && Frozen)
                Game1.gameTimeInterval = 0;
        }

        private void OnUpdateTicked(object sender, UpdateTickedEventArgs e)
        {
            if (!cfg.RenderEnabled)
                GameRunner.instance.SuppressDraw();

            if (!loadStarted && Game1.gameMode == 0 && Game1.activeClickableMenu is TitleMenu)
            {
                if (++titleTicks >= cfg.StartDelayTicks && !string.IsNullOrEmpty(cfg.SaveName))
                {
                    loadStarted = true;
                    Monitor.Log($"Loading '{cfg.SaveName}' as multiplayer host.", LogLevel.Info);
                    Game1.multiplayerMode = 2;
                    Game1.options.enableServer = true;
                    SaveGame.Load(cfg.SaveName);
                    Game1.exitActiveMenu();
                }
                return;
            }

            if (!Context.IsWorldReady || !e.IsMultipleOf(30))
                return;

            var host = Game1.player;
            if (host != null)
            {
                if (!host.hidden.Value) host.hidden.Value = true;
                if (host.questLog.Count > 0) host.questLog.Clear();
                bool sleepPhase = Game1.timeOfDay >= 2200 || Game1.netReady.GetNumberReady("sleep") > 0;
                string want = sleepPhase ? "FarmHouse" : "Desert";
                if (host.currentLocation != null && host.currentLocation.Name != want
                    && !Game1.fadeToBlack && !Game1.eventUp && Game1.activeClickableMenu == null)
                {
                    if (!sleepPhase) host.isInBed.Value = false;
                    if (sleepPhase) Game1.warpFarmer("FarmHouse", 9, 8, 2);
                    else Game1.warpFarmer("Desert", 35, 40, 2);
                }
                if (sleepPhase && Game1.netReady.GetNumberReady("sleep") > 0 && !loggedSleep)
                {
                    loggedSleep = true;
                    Monitor.Log($"Sleep check: {Game1.netReady.GetNumberReady("sleep")} ready, host in {host.currentLocation?.Name}, host ready={Game1.netReady.IsReady("sleep")}", LogLevel.Info);
                }
                if (!sleepPhase) loggedSleep = false;
            }

            bool anyReady = Game1.netReady.GetNumberReady("sleep") > 0;
            if (!anyReady && Game1.timeOfDay < 2200) sleepStarted = false;
            if (anyReady && !sleepStarted && host != null && host.currentLocation != null && host.currentLocation.Name == "FarmHouse"
                && !Game1.fadeToBlack && !Game1.eventUp && Game1.activeClickableMenu == null)
            {
                sleepStarted = true;
                typeof(GameLocation).GetMethod("startSleep", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic).Invoke(host.currentLocation, null);
                Monitor.Log("Host went to sleep.", LogLevel.Info);
            }

            if (Game1.activeClickableMenu is ShippingMenu shipping)
                shipping.receiveLeftClick(shipping.okButton.bounds.Center.X, shipping.okButton.bounds.Center.Y);
            else if (Game1.activeClickableMenu is LevelUpMenu or DialogueBox)
                Game1.activeClickableMenu.exitThisMenu();
        }
    }
}

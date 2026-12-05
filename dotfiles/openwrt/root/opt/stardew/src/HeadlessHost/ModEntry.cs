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
        private Config cfg;
        private bool? forced;
        private bool loadStarted;

        private bool Frozen => forced ?? (cfg.FreezeTime && Game1.otherFarmers.Count == 0);
        private int titleTicks;

        public override void Entry(IModHelper helper)
        {
            cfg = helper.ReadConfig<Config>();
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

        private void OnUpdateTicking(object sender, UpdateTickingEventArgs e)
        {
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

            if (Game1.netReady.GetNumberReady("sleep") > 0 && !Game1.netReady.IsReady("sleep"))
                Game1.netReady.SetLocalReady("sleep", true);

            if (Game1.activeClickableMenu is ShippingMenu shipping)
                shipping.receiveLeftClick(shipping.okButton.bounds.Center.X, shipping.okButton.bounds.Center.Y);
            else if (Game1.activeClickableMenu is LevelUpMenu or DialogueBox)
                Game1.activeClickableMenu.exitThisMenu();
        }
    }
}

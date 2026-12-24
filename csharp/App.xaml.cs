using System.Windows;

namespace DesktopWeibo;

public partial class App : Application
{
    public static AppState State { get; private set; }

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        var cli = CliOptions.Parse(e.Args);
        State = AppState.Load(cli);
        Theme.Apply(State.S.Theme);
        ShutdownMode = ShutdownMode.OnMainWindowClose;
        var win = new MainWindow();
        MainWindow = win;
        win.Show();
    }
}
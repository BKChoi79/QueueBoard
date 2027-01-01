using System.ComponentModel;
using System.Drawing;
using System.IO;
using System.Windows;
using Forms = System.Windows.Forms;

namespace QueueBoardApp;

/// <summary>
/// Main desktop window hosting the embedded Queueboard UI via WebView2 with system tray support.
/// </summary>
public partial class MainWindow : Window
{
    private readonly BoardStore _store;
    private readonly BoardServer _server;
    private readonly BoardWorker _worker;
    private readonly Forms.NotifyIcon _trayIcon;
    private bool _isExiting;

    /// <summary>
    /// Initializes the embedded local server, WebView2 browser, and Windows tray icon.
    /// </summary>
    public MainWindow()
    {
        InitializeComponent();

        string webDir = Path.Combine(AppContext.BaseDirectory, "web");
        _store = new BoardStore();
        _server = new BoardServer(_store, webDir);
        _server.Start();
        _worker = new BoardWorker(_store);
        _worker.Start();

        _trayIcon = CreateTrayIcon(Path.Combine(webDir, "queueboard.ico"));

        Loaded += OnLoadedAsync;
        Closing += OnWindowClosing;
    }

    private async void OnLoadedAsync(object sender, RoutedEventArgs e)
    {
        try
        {
            await BrowserView.EnsureCoreWebView2Async();
            BrowserView.CoreWebView2.Navigate(_server.BaseUrl);
        }
        catch (Exception ex)
        {
            System.Windows.MessageBox.Show(
                $"WebView2 초기화에 실패했습니다.\n{ex.Message}",
                "QueueBoard",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
    }

    private Forms.NotifyIcon CreateTrayIcon(string iconPath)
    {
        Forms.ContextMenuStrip menu = new();
        Forms.ToolStripMenuItem openItem = new("열기");
        openItem.Click += (_, _) => Dispatcher.Invoke(RestoreWindow);
        Forms.ToolStripMenuItem exitItem = new("종료");
        exitItem.Click += (_, _) => Dispatcher.Invoke(ExitApplication);
        menu.Items.Add(openItem);
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add(exitItem);

        Forms.NotifyIcon tray = new()
        {
            Text = "QueueBoard",
            Icon = File.Exists(iconPath) ? new Icon(iconPath) : SystemIcons.Application,
            ContextMenuStrip = menu,
            Visible = true
        };
        tray.DoubleClick += (_, _) => Dispatcher.Invoke(RestoreWindow);
        return tray;
    }

    private void RestoreWindow()
    {
        Show();
        if (WindowState == WindowState.Minimized)
        {
            WindowState = WindowState.Normal;
        }

        Activate();
    }

    private void OnWindowClosing(object? sender, CancelEventArgs e)
    {
        if (!_isExiting)
        {
            e.Cancel = true;
            Hide();
            return;
        }

        _trayIcon.Visible = false;
        _trayIcon.Dispose();
        _worker.Dispose();
        _server.Dispose();
    }

    private void ExitApplication()
    {
        _isExiting = true;
        Close();
    }
}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Sleeve Garden")]
[assembly: AssemblyVersion("0.2.0.0")]
class Garden {
    static readonly Dictionary<string,byte[]> files = new Dictionary<string,byte[]>();
    static readonly Dictionary<string,string> types = new Dictionary<string,string> {
        {".html","text/html; charset=utf-8"}, {".js","text/javascript"}, {".css","text/css"},
        {".json","application/json"}, {".txt","text/plain; charset=utf-8"},
        {".jpg","image/jpeg"}, {".webp","image/webp"}, {".png","image/png"}, {".svg","image/svg+xml"}
    };
    static string host;
    static void Serve(object obj) {
        using(var client=(TcpClient)obj) try {
            client.ReceiveTimeout=4000;
            client.SendTimeout=10000;
            var stream=client.GetStream();
            var buf=new byte[16384];
            string header="";
            int n=0;
            while(!header.Contains("\r\n\r\n")) {
                int got=stream.Read(buf,n,buf.Length-n);
                if(got==0)return;
                n+=got;
                header=Encoding.ASCII.GetString(buf,0,n);
            }
            string[] parts=header.Split(' ');
            if(parts.Length<3 || parts[0]!="GET" || header.IndexOf("\r\nHost: "+host+"\r\n",StringComparison.OrdinalIgnoreCase)<0)return;
            string name=parts[1].Split('?')[0];
            if(name=="/")name="/index.html";
            byte[] data;
            bool ok=files.TryGetValue(name,out data);
            string mime=ok ? types[Path.GetExtension(name)] : "text/plain";
            if(!ok)data=new byte[0];
            var response=Encoding.ASCII.GetBytes("HTTP/1.1 "+(ok?"200 OK":"404 Not Found")+"\r\nContent-Type: "+mime+
                "\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: "+data.Length+"\r\n\r\n");
            stream.Write(response,0,response.Length);
            stream.Write(data,0,data.Length);
        } catch(IOException) {} catch(SocketException) {}
    }
    static void Open() {
        string url="http://"+host+"/";
        string edge=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Microsoft","Edge","Application","msedge.exe");
        if(File.Exists(edge)) Process.Start(edge,"--app="+url);
        else Process.Start(url);
    }
    [STAThread] static int Main(string[] args) {
        bool test=args.Length==1 && args[0]=="--test";
        using(var zip=new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("site.zip"))) {
            foreach(var entry in zip.Entries)using(var output=new MemoryStream()) {
                using(var input=entry.Open()) input.CopyTo(output);
                files.Add("/"+entry.FullName,output.ToArray());
            }
        }
        var server=new TcpListener(IPAddress.Loopback,test?0:5173);
        server.ExclusiveAddressUse=true;
        try { server.Start(); } catch(SocketException) {
            host="127.0.0.1:5173";
            try {
                using(var web=new WebClient()) {
                    if(web.DownloadString("http://"+host+"/").Contains("<title>Sleeve Garden")) { Open(); return 0; }
                }
            } catch(WebException) {}
            MessageBox.Show("请先关闭占用 5173 端口的程序。","Sleeve Garden");
            return 1;
        }
        host=server.LocalEndpoint.ToString();
        var worker=new Thread(delegate() {
            try { while(true)ThreadPool.QueueUserWorkItem(Serve,server.AcceptTcpClient()); }
            catch(SocketException){} catch(ObjectDisposedException){}
        });
        worker.IsBackground=true;
        worker.Start();
        if(test) {
            try {
                using(var web=new WebClient()) {
                    web.Proxy=null;
                    foreach(string path in files.Keys)
                        if(web.DownloadData("http://"+host+path).Length!=files[path].Length)return 3;
                }
            } catch(Exception) {return 4;}
            return files.Count>=115 ? 0 : 5;
        }
        using(var tray=new NotifyIcon()) {
            tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            tray.Text="Sleeve Garden";
            tray.ContextMenu=new ContextMenu(new MenuItem[]{
                new MenuItem("打开画廊",delegate{Open();}),
                new MenuItem("退出 Sleeve Garden",delegate{Application.Exit();})
            });
            tray.DoubleClick+=delegate { Open(); };
            tray.Visible=true;
            Open();
            Application.Run();
            tray.Visible=false;
        }
        server.Stop();
        return 0;
    }
}

// Weapon Modder – Desktop-Fenster.
// Die komplette Oberfläche (WeaponModder.html) ist in die exe eingebettet und wird
// über einen lokalen Mini-Server (nur 127.0.0.1) in einem WebView2-Fenster angezeigt.
package main

import (
	_ "embed"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
)

//go:embed WeaponModder.html
var page []byte

// Fester Port, damit gespeicherte Einstellungen (localStorage) zwischen Starts erhalten bleiben.
const preferredAddr = "127.0.0.1:47815"

func main() {
	ln, err := net.Listen("tcp", preferredAddr)
	if err != nil {
		// Port belegt (z. B. zweite Instanz): freien Port nehmen
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fail("Lokaler Server konnte nicht gestartet werden: " + err.Error())
			return
		}
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(page)
	})
	go http.Serve(ln, mux)
	url := fmt.Sprintf("http://%s/", ln.Addr().String())

	dataDir := ""
	if base, err := os.UserCacheDir(); err == nil {
		dataDir = filepath.Join(base, "WeaponModder", "webview")
	}
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  dataDir,
		WindowOptions: webview2.WindowOptions{
			Title:  "Weapon Modder",
			Width:  1500,
			Height: 1000,
			Center: true,
		},
	})
	if w == nil {
		fail("Das Fenster konnte nicht erstellt werden.\n\nVermutlich fehlt die Microsoft Edge WebView2 Runtime. Sie ist bei Windows 10/11 normalerweise vorinstalliert und kann bei Microsoft kostenlos geladen werden.")
		return
	}
	defer w.Destroy()
	w.Navigate(url)
	w.Run()
}

func fail(msg string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	t, _ := syscall.UTF16PtrFromString("Weapon Modder")
	m, _ := syscall.UTF16PtrFromString(msg)
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
}

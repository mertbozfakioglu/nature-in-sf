import SwiftUI
import AVFoundation
import WebKit

@main
struct FootstepsOfSpringApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var game = GameController()

    init() {
        // Ambient: the game's rain and wind mix with the user's music and respect the silent switch.
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
    }

    var body: some Scene {
        WindowGroup {
            GameView(controller: game)
                .background(Color("Paper"))
                .ignoresSafeArea()
        }
        .onChange(of: scenePhase) { phase in
            switch phase {
            case .active: game.haptics.restart()
            default: game.saveNow()
            }
        }
    }
}

struct GameView: UIViewRepresentable {
    let controller: GameController
    func makeUIView(context: Context) -> WKWebView { controller.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

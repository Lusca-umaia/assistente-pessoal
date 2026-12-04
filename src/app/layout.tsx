import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Toaster } from "sonner";
import { QueryProvider } from "@/context/query-provider";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "Jarvis", template: "%s, Jarvis" },
  description: "Assistente pessoal: tarefas, agenda, reuniões e conversa",
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={archivo.variable}>
      <body className="min-h-screen font-sans">
        <QueryProvider>{children}</QueryProvider>
        <Toaster
          theme="dark"
          position="top-right"
          toastOptions={{ style: { background: "#0b0e10", border: "1px solid #20262a", color: "#f2f4f5", fontFamily: "inherit" } }}
        />
      </body>
    </html>
  );
}


'use client';

import { WifiOff } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function OfflinePage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-muted/50">
      <Card className="m-4 text-center">
        <CardHeader>
          <div className="flex justify-center mb-4">
            <WifiOff className="h-12 w-12 text-destructive" />
          </div>
          <CardTitle>Você está offline</CardTitle>
          <CardDescription>
            Parece que você perdeu a conexão com a internet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Enquanto estiver offline, você pode visualizar as páginas que já visitou. Novas informações e funcionalidades estarão disponíveis assim que a conexão for restaurada.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

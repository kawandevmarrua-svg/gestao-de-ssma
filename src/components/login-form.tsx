
'use client';

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { useToast } from "@/hooks/use-toast";
import { collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./ui/select";

interface Plant {
  id: string;
  name: string;
}

export function LoginForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedPlantName, setSelectedPlantName] = useState('');
  const [plants, setPlants] = useState<Plant[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchPlants = async () => {
      try {
        const plantsSnapshot = await getDocs(query(collection(db, 'plants'), orderBy('name')));
        const fetchedPlants: Plant[] = [];
        plantsSnapshot.forEach((doc) => {
          fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
        });
        setPlants(fetchedPlants);
      } catch (error) {
        console.error("Error fetching plants: ", error);
        toast({
          variant: "destructive",
          title: "Erro ao carregar plantas",
          description: "Não foi possível buscar a lista de plantas/projetos.",
        });
      }
    };
    fetchPlants();
  }, [toast]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedPlantName) {
        toast({
            variant: "destructive",
            title: "Seleção obrigatória",
            description: "Por favor, selecione uma planta/projeto para continuar.",
        });
        return;
    }

    setLoading(true);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      const q = query(collection(db, "users"), where("email", "==", user.email));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        await signOut(auth);
        toast({
            variant: "destructive",
            title: "Falha no login",
            description: "Usuário não encontrado em nossa base de dados.",
        });
        setLoading(false);
        return;
      }

      const userDoc = querySnapshot.docs[0].data();
      const selectedPlant = plants.find(p => p.name === selectedPlantName);
      
      if (userDoc.profile !== 'Administrador' && userDoc.plantId !== selectedPlantName) {
        await signOut(auth);
        toast({
            variant: "destructive",
            title: "Acesso Negado",
            description: "Você não tem acesso a essa planta. Entre em contato com o administrador.",
        });
        setLoading(false);
        return;
      }
      
      localStorage.setItem('selectedPlantId', selectedPlantName);
      if (selectedPlant) {
        localStorage.setItem('selectedPlantName', selectedPlant.name);
      }
      
      router.push("/dashboard");

    } catch (error: any) {
        let description = "Ocorreu um erro desconhecido. Tente novamente.";
        if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
            description = "Credenciais inválidas. Por favor, verifique seu e-mail e senha.";
        }
        console.error("Erro de login:", error);
        toast({
            variant: "destructive",
            title: "Falha no login",
            description: description,
        });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleLogin} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email" className="bg-[#696969] text-white p-2 rounded-md block">E-mail</Label>
        <Input id="email" type="email" placeholder="m@exemplo.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password" className="bg-[#696969] text-white p-2 rounded-md block">Senha</Label>
        <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
       <div className="space-y-2">
        <Label htmlFor="plant" className="bg-[#696969] text-white p-2 rounded-md block">Planta/Projeto</Label>
        <Select value={selectedPlantName} onValueChange={setSelectedPlantName}>
          <SelectTrigger id="plant">
            <SelectValue placeholder="Selecione uma planta/projeto" />
          </SelectTrigger>
          <SelectContent>
            {plants.map((plant) => (
              <SelectItem key={plant.id} value={plant.name}>
                {plant.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? 'Entrando...' : 'Login'}
      </Button>
    </form>
  );
}

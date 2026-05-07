
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  query,
  orderBy,
  getDoc,
} from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { compressImage } from '@/lib/utils';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, User as UserIcon } from 'lucide-react';

interface User {
  id: string;
  name: string;
  email: string;
  profile: string;
  photoUrl?: string;
  photoPath?: string;
  plantId?: string;
}

interface Plant {
  id: string;
  name: string;
}

const userProfiles = ['Preposto', 'Tec Meio Ambiente', 'Tec Segurança', 'Encarregado', 'Supervisor', 'Administrador', 'Convidado'];

export default function UserFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userId = searchParams.get('id');
  const { toast } = useToast();

  const [plants, setPlants] = useState<Plant[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pageTitle, setPageTitle] = useState('Adicionar Novo Usuário');
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [currentUserData, setCurrentUserData] = useState({ name: '', email: '', profile: '', plantId: '' });
  const [photoFile, setPhotoFile] = useState<{ file: File, preview: string } | null>(null);

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const plantsSnapshot = await getDocs(query(collection(db, 'plants'), orderBy('name')));
        const fetchedPlants: Plant[] = [];
        plantsSnapshot.forEach((doc) => {
          fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
        });
        setPlants(fetchedPlants);

        if (userId) {
          setPageTitle('Editar Usuário');
          const docRef = doc(db, 'users', userId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const user = { id: docSnap.id, ...docSnap.data() } as User;
            setEditingUser(user);
            setCurrentUserData({
              name: user.name,
              email: user.email,
              profile: user.profile,
              plantId: user.plantId || '',
            });
          } else {
            toast({ variant: 'destructive', title: 'Erro', description: 'Usuário não encontrado.' });
            router.push('/dashboard/users');
          }
        }
      } catch (error) {
        console.error("Error fetching data: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados.' });
      }
    };

    fetchInitialData();
  }, [userId, router, toast]);

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const compressedDataUrl = await compressImage(file);
      setPhotoFile({ file: file, preview: compressedDataUrl });
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserData.name || !currentUserData.email || !currentUserData.profile) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Por favor, preencha todos os campos obrigatórios.' });
      return;
    }

    setIsSubmitting(true);
    let photoData = {
      photoUrl: editingUser?.photoUrl || null,
      photoPath: editingUser?.photoPath || null,
    };

    try {
      if (photoFile) {
        if (editingUser?.photoPath) {
          await deleteObject(ref(storage, editingUser.photoPath));
        }
        const filePath = `user-photos/${Date.now()}-${photoFile.file.name}`;
        const storageRef = ref(storage, filePath);
        await uploadString(storageRef, photoFile.preview, 'data_url');
        const downloadURL = await getDownloadURL(storageRef);
        photoData = { photoUrl: downloadURL, photoPath: filePath };
      }

      const userData = {
        name: currentUserData.name,
        email: currentUserData.email,
        profile: currentUserData.profile,
        plantId: currentUserData.plantId,
        ...photoData
      };

      if (editingUser) {
        const userDocRef = doc(db, 'users', editingUser.id);
        await setDoc(userDocRef, userData, { merge: true });
        toast({ title: 'Sucesso', description: 'Usuário atualizado com sucesso.' });
      } else {
        await addDoc(collection(db, 'users'), userData);
        toast({ title: 'Sucesso', description: 'Usuário adicionado com sucesso.' });
      }
      router.push('/dashboard/users');
    } catch (error) {
      console.error("Error saving user: ", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o usuário.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">{pageTitle}</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Preencha as informações do usuário.
          </p>
        </div>
      </header>
      <form onSubmit={handleSaveUser}>
        <Card>
          <CardContent className="pt-6 space-y-6">
            <div className="flex flex-col items-center gap-4">
              <Avatar className="h-24 w-24">
                <AvatarImage src={photoFile?.preview || editingUser?.photoUrl} />
                <AvatarFallback><UserIcon className="h-12 w-12" /></AvatarFallback>
              </Avatar>
              <Input id="photo" type="file" accept="image/*" onChange={handlePhotoChange} className="max-w-xs" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Nome</Label>
              <Input id="name" value={currentUserData.name} onChange={(e) => setCurrentUserData({ ...currentUserData, name: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={currentUserData.email} onChange={(e) => setCurrentUserData({ ...currentUserData, email: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile">Perfil</Label>
              <Select
                value={currentUserData.profile}
                onValueChange={(value) => setCurrentUserData({ ...currentUserData, profile: value })}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um perfil" />
                </SelectTrigger>
                <SelectContent>
                  {userProfiles.map((profile) => (
                    <SelectItem key={profile} value={profile}>
                      {profile}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="plant">Planta/Projeto</Label>
              <Select
                value={currentUserData.plantId}
                onValueChange={(value) => {
                  const finalValue = value === '__none__' ? '' : value;
                  setCurrentUserData({ ...currentUserData, plantId: finalValue });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma planta/projeto" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Nenhuma</SelectItem>
                  {plants.map((plant) => (
                    <SelectItem key={plant.id} value={plant.name}>
                      {plant.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-4 pt-4 border-t">
              <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}

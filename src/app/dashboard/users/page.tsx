
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  doc,
  deleteDoc,
  query,
  orderBy,
  where,
} from 'firebase/firestore';
import { db, storage } from '@/lib/firebase';
import { ref, deleteObject } from 'firebase/storage';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MoreHorizontal, PlusCircle, X, Building } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';


interface User {
  id: string; // Firestore document ID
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

const profileColors: { [key: string]: string } = {
  'Preposto': 'border-blue-300 text-blue-800 dark:text-blue-300',
  'Tec Meio Ambiente': 'border-green-300 text-green-800 dark:text-green-300',
  'Tec Segurança': 'border-yellow-300 text-yellow-800 dark:text-yellow-300',
  'Encarregado': 'border-purple-300 text-purple-800 dark:text-purple-300',
  'Administrador': 'border-indigo-300 text-indigo-800 dark:text-indigo-300',
  'Supervisor': 'border-pink-300 text-pink-800 dark:text-pink-300',
  'Convidado': 'border-gray-300 text-gray-800 dark:text-gray-300',
};

const userProfiles = ['Preposto', 'Tec Meio Ambiente', 'Tec Segurança', 'Encarregado', 'Supervisor', 'Administrador', 'Convidado'];


export default function UserControlPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<string | null>(null);

  const [filters, setFilters] = useState({ name: '', email: '', profile: 'all', plantId: 'all' });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;
  const { toast } = useToast();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(userQuery);
            if (!querySnapshot.empty) {
                setUserProfile(querySnapshot.docs[0].data().profile);
            }
        }
    });

    const fetchInitialData = async () => {
      setLoading(true);
      
      try {
        const usersQuery = query(collection(db, 'users'), orderBy('name'));
        
        const [usersSnapshot, plantsSnapshot] = await Promise.all([
            getDocs(usersQuery),
            getDocs(query(collection(db, 'plants'), orderBy('name')))
        ]);

        let fetchedUsers: User[] = [];
        usersSnapshot.forEach((doc) => {
          fetchedUsers.push({ id: doc.id, ...doc.data() } as User);
        });
        setUsers(fetchedUsers);
        
        const fetchedPlants: Plant[] = [];
        plantsSnapshot.forEach(doc => {
            fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
        });
        setPlants(fetchedPlants);

      } catch (error) {
        console.error("Error fetching data: ", error);
      } finally {
        setLoading(false);
      }
    };

    if(userProfile !== null) {
        fetchInitialData();
    }
    
    return () => unsubscribe();
  }, [userProfile]);

  const handleFilterChange = (filterName: keyof typeof filters, value: string) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setFilters({ name: '', email: '', profile: 'all', plantId: 'all' });
    setCurrentPage(1);
  };

  const filteredUsers = useMemo(() => {
    const plantId = localStorage.getItem('selectedPlantId');
    const isAdmin = userProfile === 'Administrador';
    
    let filtered = users;

    if (!isAdmin && plantId) {
        filtered = users.filter(user => user.plantId === plantId);
    }
    
    return filtered.filter(user => {
      const plantFilterMatch = isAdmin ? (filters.plantId === 'all' || user.plantId === filters.plantId) : true;
      const nameMatch = filters.name === '' || user.name.toLowerCase().includes(filters.name.toLowerCase());
      const emailMatch = filters.email === '' || user.email.toLowerCase().includes(filters.email.toLowerCase());
      const profileMatch = filters.profile === 'all' || user.profile === filters.profile;
      
      return plantFilterMatch && nameMatch && emailMatch && profileMatch;
    });
  }, [users, filters, userProfile]);
  
  const paginatedUsers = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredUsers.slice(startIndex, endIndex);
  }, [filteredUsers, currentPage]);

  const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);
  
  const openDeleteAlert = (user: User) => {
    setDeletingUser(user);
    setIsDeleteAlertOpen(true);
  };
  
  const handleDeleteUser = async () => {
    if (deletingUser) {
      try {
        if (deletingUser.photoPath) {
          await deleteObject(ref(storage, deletingUser.photoPath));
        }
        await deleteDoc(doc(db, 'users', deletingUser.id));
        setUsers(users.filter(u => u.id !== deletingUser.id));
        toast({ title: 'Sucesso', description: 'Usuário excluído com sucesso.' });
      } catch (error) {
        console.error("Error deleting user: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao excluir o usuário.' });
      } finally {
        setIsDeleteAlertOpen(false);
        setDeletingUser(null);
      }
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Controle de Acesso</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Gerencie perfis de usuário e permissões.</p>
        </div>
        <div className="flex items-center gap-2">
            <Button asChild variant="outline">
                <Link href="/dashboard/users/plants/form">
                    <Building className="mr-2 h-4 w-4" />
                    Cadastrar Planta/Projeto
                </Link>
            </Button>
            <Button asChild>
                <Link href="/dashboard/users/form">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Adicionar Usuário
                </Link>
            </Button>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Lista de Usuários</CardTitle>
          <CardDescription>Uma lista de todos os usuários no sistema.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-6 p-4 border rounded-lg bg-muted/50">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <Input 
                placeholder="Filtrar por nome..." 
                value={filters.name} 
                onChange={(e) => handleFilterChange('name', e.target.value)}
              />
              <Input 
                placeholder="Filtrar por email..." 
                value={filters.email} 
                onChange={(e) => handleFilterChange('email', e.target.value)}
              />
              <Select value={filters.profile} onValueChange={(v) => handleFilterChange('profile', v)}>
                <SelectTrigger><SelectValue placeholder="Filtrar por Perfil" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Perfis</SelectItem>
                  {userProfiles.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
              {userProfile === 'Administrador' && (
                <Select value={filters.plantId} onValueChange={(v) => handleFilterChange('plantId', v)}>
                    <SelectTrigger><SelectValue placeholder="Filtrar por Planta/Projeto" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Todas as Plantas</SelectItem>
                        {plants.map(p => <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>)}
                    </SelectContent>
                </Select>
              )}
              <Button variant="ghost" onClick={clearFilters}>
                <X className="mr-2 h-4 w-4" />
                Limpar Filtros
              </Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Planta/Projeto</TableHead>
                <TableHead>Foto</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center">Carregando...</TableCell>
                </TableRow>
              ) : (
                paginatedUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>{user.plantId || 'N/A'}</TableCell>
                    <TableCell>
                      <Avatar>
                        <AvatarImage src={user.photoUrl} />
                        <AvatarFallback>
                          {user.name.split(' ').map(n => n[0]).join('')}
                        </AvatarFallback>
                      </Avatar>
                    </TableCell>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={profileColors[user.profile] || ''}>
                        {user.profile}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem asChild>
                            <Link href={`/dashboard/users/form?id=${user.id}`}>Editar</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={() => openDeleteAlert(user)}>Excluir</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
          <span className="text-sm text-muted-foreground">
            Página {currentPage} de {totalPages}
          </span>
          <Button
            variant="outline"
            onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
            disabled={currentPage === 1}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
            disabled={currentPage === totalPages}
          >
            Próximo
          </Button>
        </CardFooter>
      </Card>
      
      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa ação não pode ser desfeita. Isso excluirá permanentemente o usuário "{deletingUser?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}

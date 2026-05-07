
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  or,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import {
  Download,
  File as FileIcon,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { format } from 'date-fns';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';

interface SharedDocument {
  id: string;
  documentId: string;
  documentName: string;
  documentUrl: string;
  sharedAt: string;
  sharedById: string;
  sharedByName: string;
  sharedWithId: string;
  sharedWithName: string;
}

interface AppUser {
  id: string;
  name: string;
  email: string;
  profile: string;
}

export default function SharedDocumentsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [sharedDocuments, setSharedDocuments] = useState<SharedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        const userQuery = query(collection(db, "users"), where("email", "==", user.email));
        getDocs(userQuery).then(querySnapshot => {
          if (!querySnapshot.empty) {
            const userDoc = querySnapshot.docs[0];
            setAppUser({ id: userDoc.id, ...userDoc.data() } as AppUser);
          } else {
            router.push('/login');
          }
        });
      } else {
        router.push('/login');
      }
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!appUser) return;
    
    const fetchSharedDocuments = async () => {
      setLoading(true);
      try {
        const q = query(
          collection(db, 'shared-documents'),
          or(
            where('sharedById', '==', appUser.id),
            where('sharedWithId', '==', appUser.id)
          ),
          orderBy('sharedAt', 'desc')
        );

        const querySnapshot = await getDocs(q);
        const fetchedDocs: SharedDocument[] = [];
        querySnapshot.forEach(doc => {
          fetchedDocs.push({ id: doc.id, ...doc.data() } as SharedDocument);
        });
        setSharedDocuments(fetchedDocs);

      } catch (error) {
        console.error("Error fetching shared documents:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os documentos compartilhados.' });
      } finally {
        setLoading(false);
      }
    };

    fetchSharedDocuments();
  }, [appUser, toast]);
  
  const paginatedDocuments = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return sharedDocuments.slice(startIndex, endIndex);
  }, [sharedDocuments, currentPage]);

  const totalPages = Math.ceil(sharedDocuments.length / ITEMS_PER_PAGE);

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
          Documentos Compartilhados
        </h1>
        <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
          Visualize arquivos que você compartilhou e que foram compartilhados com você.
        </p>
      </header>
      
      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome do Arquivo</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Compartilhado por</TableHead>
                <TableHead>Compartilhado com</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24">Carregando...</TableCell>
                </TableRow>
              ) : paginatedDocuments.length > 0 ? (
                paginatedDocuments.map(doc => (
                  <TableRow key={doc.id}>
                    <TableCell className="font-medium">{doc.documentName}</TableCell>
                    <TableCell>{format(new Date(doc.sharedAt), 'dd/MM/yyyy HH:mm')}</TableCell>
                    <TableCell>{doc.sharedByName}</TableCell>
                    <TableCell>{doc.sharedWithName}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="icon">
                        <a href={doc.documentUrl} target="_blank" rel="noopener noreferrer">
                          <Download className="h-4 w-4" />
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24">Nenhum documento compartilhado encontrado.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        {totalPages > 1 && (
          <CardFooter className="flex justify-end items-center gap-4">
            <span className="text-sm text-muted-foreground">Página {currentPage} de {totalPages}</span>
            <Button
              variant="outline"
              onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
            >
              Próximo
            </Button>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}

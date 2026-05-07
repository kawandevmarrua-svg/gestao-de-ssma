
'use client';

import React, { useState, useMemo, useEffect } from 'react';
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
import {
  PlusCircle,
  FileEdit,
  FileCheck,
  FileX,
  MoreHorizontal,
  Download,
  Paperclip,
  Trash2,
  File as FileIcon,
  Eraser,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { format } from 'date-fns';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  doc,
  orderBy,
  writeBatch,
  addDoc,
} from 'firebase/firestore';
import {
  ref,
  deleteObject,
} from 'firebase/storage';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type DocumentStatus = 'Em elaboração' | 'Aprovado' | 'Obsoleto';

interface Document {
  id: string;
  plantId: string;
  createdAt: string;
  author: string;
  lastModifiedAt: string;
  lastModifiedBy: string;
  docNumber: string;
  docName: string;
  version: string;
  revision: string;
  status: DocumentStatus;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentPath?: string;
}

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

interface HistoryLog {
  id: string;
  timestamp: string;
  userName: string;
  userEmail: string;
  userProfile: string;
  action: string;
  documentName: string;
}

const statusConfig: {
  [key in DocumentStatus]: {
    color: string;
    icon: React.ElementType;
    badge: string;
  };
} = {
  'Em elaboração': {
    color: 'text-yellow-600',
    icon: FileEdit,
    badge: 'bg-yellow-500 hover:bg-yellow-600',
  },
  Aprovado: {
    color: 'text-green-600',
    icon: FileCheck,
    badge: 'bg-green-500 hover:bg-green-600',
  },
  Obsoleto: {
    color: 'text-gray-600',
    icon: FileX,
    badge: 'bg-gray-500 hover:bg-gray-500',
  },
};

export default function DocumentRevisionPage() {
  const router = useRouter();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [history, setHistory] = useState<HistoryLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isClearHistoryAlertOpen, setIsClearHistoryAlertOpen] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<Document | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [historyCurrentPage, setHistoryCurrentPage] = useState(1);
  const HISTORY_ITEMS_PER_PAGE = 10;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
        if (user) {
            const userQuery = query(collection(db, "users"), where("email", "==", user.email));
            getDocs(userQuery).then(querySnapshot => {
                if (!querySnapshot.empty) {
                    const userDoc = querySnapshot.docs[0].data() as AppUser;
                    setAppUser(userDoc);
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

    const fetchInitialData = async () => {
      setLoading(true);
      const plantId = localStorage.getItem('selectedPlantId');
      if (!plantId && appUser.profile !== 'Administrador') {
          setDocuments([]);
          setHistory([]);
          setLoading(false);
          return;
      }

      try {
        let docsQuery;
        if (appUser.profile === 'Administrador') {
            docsQuery = query(collection(db, 'documents'), orderBy('createdAt', 'desc'));
        } else {
            docsQuery = query(collection(db, 'documents'), where('plantId', '==', plantId), orderBy('createdAt', 'desc'));
        }

        const [docsSnapshot, historySnapshot] = await Promise.all([
          getDocs(docsQuery),
          getDocs(query(collection(db, 'document-history'), orderBy('timestamp', 'desc'))),
        ]);

        const fetchedDocs: Document[] = [];
        docsSnapshot.forEach((doc) => {
          fetchedDocs.push({ id: doc.id, ...doc.data() } as Document);
        });
        setDocuments(fetchedDocs);

        const fetchedHistory: HistoryLog[] = [];
        historySnapshot.forEach((doc) => {
          fetchedHistory.push({ id: doc.id, ...doc.data() } as HistoryLog);
        });
        setHistory(fetchedHistory);
      } catch (error) {
        console.error('Error fetching initial data:', error);
      } finally {
        setLoading(false);
      }
    };
    
    fetchInitialData();
  }, [appUser]);

  const paginatedHistory = useMemo(() => {
    const startIndex = (historyCurrentPage - 1) * HISTORY_ITEMS_PER_PAGE;
    const endIndex = startIndex + HISTORY_ITEMS_PER_PAGE;
    return history.slice(startIndex, endIndex);
  }, [history, historyCurrentPage]);

  const totalHistoryPages = Math.ceil(history.length / HISTORY_ITEMS_PER_PAGE);

  const statusCounts = useMemo(() => {
    return documents.reduce(
      (acc, doc) => {
        acc[doc.status] = (acc[doc.status] || 0) + 1;
        return acc;
      },
      {} as Record<DocumentStatus, number>
    );
  }, [documents]);

  const addHistoryLog = async (action: string, documentName: string) => {
    if (!appUser) return;
    const newLog: Omit<HistoryLog, 'id'> = {
      timestamp: new Date().toISOString(),
      userName: appUser.name,
      userEmail: appUser.email,
      userProfile: appUser.profile,
      action,
      documentName,
    };
    try {
        const docRef = await addDoc(collection(db, 'document-history'), newLog);
        setHistory((prev) => [{ id: docRef.id, ...newLog }, ...prev]);
    } catch (error) {
        console.error("Error adding history log:", error);
    }
  };

  const openDeleteDialog = (doc: Document) => {
    setDeletingDoc(doc);
    setIsDeleteAlertOpen(true);
  };

  const handleDeleteDocument = async () => {
    if (!deletingDoc) return;
    
    try {
      if (deletingDoc.attachmentPath) {
        const storageRef = ref(storage, deletingDoc.attachmentPath);
        await deleteObject(storageRef);
      }
      await deleteDoc(doc(db, 'documents', deletingDoc.id));
      setDocuments(documents.filter(d => d.id !== deletingDoc.id));
      addHistoryLog('Documento Excluído', deletingDoc.docName);
    } catch(error) {
      console.error("Error deleting document:", error);
    }
    
    setIsDeleteAlertOpen(false);
    setDeletingDoc(null);
  };
  
  const handleClearHistory = async () => {
    try {
        const historySnapshot = await getDocs(collection(db, 'document-history'));
        const batch = writeBatch(db);
        historySnapshot.docs.forEach((doc) => {
            batch.delete(doc.ref);
        });
        await batch.commit();
        setHistory([]);
    } catch (error) {
        console.error("Error clearing history:", error);
        alert("Ocorreu um erro ao limpar o histórico.");
    } finally {
        setIsClearHistoryAlertOpen(false);
    }
  };

  const formatFullDate = (dateString: string) => {
    return format(new Date(dateString), 'dd/MM/yyyy HH:mm');
  };

  const handleGeneratePdf = (document: Document) => {
    const doc: any = new jsPDF();
    
    doc.setFontSize(18);
    doc.text('MARRUA ENGENHARIA', 105, 20, { align: 'center' });
    doc.setFontSize(14);
    doc.text(document.docName, 105, 30, { align: 'center' });

    doc.autoTable({
      startY: 40,
      head: [['Item de Inspeção', 'C', 'NC', 'NA']],
      body: [['Exemplo de item 1', '', '', ''], ['Exemplo de item 2', '', '', '']], // Placeholder data
      headStyles: {
        fillColor: [41, 128, 185],
        textColor: 255,
      },
      columnStyles: {
        0: { cellWidth: 140 },
        1: { cellWidth: 10, halign: 'center' },
        2: { cellWidth: 10, halign: 'center' },
        3: { cellWidth: 10, halign: 'center' },
      },
      didDrawCell: (data: any) => {
        if (data.section === 'body' && [1, 2, 3].includes(data.column.index)) {
          doc.rect(data.cell.x + 3, data.cell.y + 2, 4, 4);
        }
      },
    });

    doc.save(`${document.docName}.pdf`);
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Controle de Revisão de Documentos
          </h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Gerencie o ciclo de vida e as versões dos seus documentos.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/document-revision/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Adicionar Documento
          </Link>
        </Button>
      </header>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(statusConfig) as DocumentStatus[]).map((status) => {
          const Icon = statusConfig[status].icon;
          return (
            <Card key={status}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{status}</CardTitle>
                <Icon className={`h-4 w-4 ${statusConfig[status].color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {statusCounts[status] || 0}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Documentos Cadastrados</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-center">Carregando documentos...</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome do Documento</TableHead>
                  <TableHead>Número</TableHead>
                  <TableHead>Versão</TableHead>
                  <TableHead>Revisão</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Anexo</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="font-medium">{doc.docName}</TableCell>
                    <TableCell>{doc.docNumber}</TableCell>
                    <TableCell>{doc.version}</TableCell>
                    <TableCell>{doc.revision}</TableCell>
                    <TableCell>
                      <Badge className={statusConfig[doc.status].badge}>
                        {doc.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {doc.attachmentUrl ? (
                        <Button asChild variant="outline" size="icon">
                          <a
                            href={doc.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Download className="h-4 w-4" />
                          </a>
                        </Button>
                      ) : (
                        <Paperclip className="h-4 w-4 text-muted-foreground" />
                      )}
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
                            <Link href={`/dashboard/document-revision/form?id=${doc.id}`}>
                              <FileEdit className="mr-2 h-4 w-4" />
                              Editar
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleGeneratePdf(doc)}>
                            <FileIcon className="mr-2 h-4 w-4" />
                            Gerar PDF
                          </DropdownMenuItem>
                          {appUser?.profile === 'Administrador' && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => openDeleteDialog(doc)}
                                className="text-destructive"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Excluir
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Histórico de Alterações</CardTitle>
              <CardDescription>
                Log de atividades recentes no controle de documentos.
              </CardDescription>
            </div>
            {appUser?.profile === 'Administrador' && (
                <Button variant="outline" size="sm" onClick={() => setIsClearHistoryAlertOpen(true)}>
                    <Eraser className="mr-2 h-4 w-4" />
                    Limpar Histórico
                </Button>
            )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Nome do Usuário</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead>Ação</TableHead>
                <TableHead>Documento</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedHistory.map((log) => (
                <TableRow key={log.id}>
                  <TableCell>{formatFullDate(log.timestamp)}</TableCell>
                  <TableCell>{log.userName}</TableCell>
                  <TableCell>{log.userEmail}</TableCell>
                  <TableCell>{log.userProfile}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        log.action.includes('Criado')
                          ? 'default'
                          : log.action.includes('Excluído')
                          ? 'destructive'
                          : 'secondary'
                      }
                    >
                      {log.action}
                    </Badge>
                  </TableCell>
                  <TableCell>{log.documentName}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
          <span className="text-sm text-muted-foreground">
            Página {historyCurrentPage} de {totalHistoryPages}
          </span>
          <Button
            variant="outline"
            onClick={() => setHistoryCurrentPage(prev => Math.max(prev - 1, 1))}
            disabled={historyCurrentPage === 1}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            onClick={() => setHistoryCurrentPage(prev => Math.min(prev + 1, totalHistoryPages))}
            disabled={historyCurrentPage === totalHistoryPages}
          >
            Próximo
          </Button>
        </CardFooter>
      </Card>

      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={setIsDeleteAlertOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o
              documento "{deletingDoc?.docName}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteDocument}>
              Confirmar Exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isClearHistoryAlertOpen}
        onOpenChange={setIsClearHistoryAlertOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Limpeza do Histórico</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Você tem certeza que deseja excluir permanentemente todo o histórico de alterações?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleClearHistory} className="bg-destructive hover:bg-destructive/90">
              Limpar Histórico
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

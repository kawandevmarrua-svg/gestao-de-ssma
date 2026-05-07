
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  doc,
  orderBy,
  addDoc,
  setDoc,
} from 'firebase/firestore';
import {
  ref,
  deleteObject,
} from 'firebase/storage';
import { auth, db, storage } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import {
  PlusCircle,
  Download,
  Trash2,
  File as FileIcon,
  Folder as FolderIcon,
  FolderPlus,
  Users,
  Upload,
  Move,
  Share2,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { format } from 'date-fns';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';

interface Document {
  id: string;
  plantId: string;
  name: string;
  description: string;
  createdAt: string;
  createdBy: string;
  fileUrl: string;
  fileName: string;
  filePath: string;
  fileType: string;
  folderId: string | null;
}

interface Folder {
  id: string;
  plantId: string;
  plantName: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  createdBy: string;
}

interface AppUser {
  id: string;
  name: string;
  email: string;
  profile: string;
}

export default function DocumentsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [documents, setDocuments] = useState<Document[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isFolderCreateOpen, setIsFolderCreateOpen] = useState(false);
  const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);

  const [newFolderName, setNewFolderName] = useState('');
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [parentFolder, setParentFolder] = useState<Folder | null>(null);
  const [movingDocument, setMovingDocument] = useState<Document | null>(null);
  const [sharingDocument, setSharingDocument] = useState<Document | null>(null);
  const [selectedUsersToShare, setSelectedUsersToShare] = useState<Set<string>>(new Set());
  const [targetFolderId, setTargetFolderId] = useState<string | null>('');
  
  const [deletingItem, setDeletingItem] = useState<{ id: string, type: 'document' | 'folder', path?: string, name: string } | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);

  const fetchItems = useCallback(async () => {
    if (!appUser) return;
    setLoading(true);
    const plantId = localStorage.getItem('selectedPlantId');
    if (!plantId && appUser.profile !== 'Administrador') {
      setDocuments([]);
      setFolders([]);
      setLoading(false);
      return;
    }

    try {
      const baseQuery = (collectionName: string) => {
        if (appUser.profile === 'Administrador') {
            return collection(db, collectionName);
        }
        return query(collection(db, collectionName), where('plantId', '==', plantId));
      }

      const [foldersSnapshot, docsSnapshot, usersSnapshot] = await Promise.all([
          getDocs(query(baseQuery('folders'), orderBy('name'))),
          getDocs(query(baseQuery('documents'), orderBy('createdAt', 'desc'))),
          getDocs(query(collection(db, 'users'), orderBy('name'))),
      ]);

      const allFolders: Folder[] = [];
      foldersSnapshot.forEach((doc) => {
        allFolders.push({ id: doc.id, ...doc.data() } as Folder);
      });
      setFolders(allFolders);

      const allDocs: Document[] = [];
      docsSnapshot.forEach((doc) => {
        allDocs.push({ id: doc.id, ...doc.data() } as Document);
      });
      setDocuments(allDocs);

      const fetchedUsers: AppUser[] = [];
      usersSnapshot.forEach(doc => fetchedUsers.push({ id: doc.id, ...doc.data()} as AppUser));
      setAllUsers(fetchedUsers);
      
    } catch (error) {
      console.error('Error fetching documents:', error);
    } finally {
      setLoading(false);
    }
  }, [appUser]);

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
    fetchItems();
  }, [appUser, fetchItems]);

  const openDeleteDialog = (item: { id: string, type: 'document' | 'folder', path?: string, name: string }) => {
    setDeletingItem(item);
    setIsDeleteAlertOpen(true);
  };

  const openMoveDialog = (doc: Document) => {
    setMovingDocument(doc);
    setTargetFolderId(doc.folderId || ''); // Pre-select current folder
    setIsMoveDialogOpen(true);
  };

  const openShareDialog = (doc: Document) => {
    setSharingDocument(doc);
    setSelectedUsersToShare(new Set());
    setIsShareDialogOpen(true);
  };

  const openCreateFolderDialog = (parent: Folder | null) => {
    setParentFolder(parent);
    setIsFolderCreateOpen(true);
  }
  
  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !appUser) return;

    const plantId = localStorage.getItem('selectedPlantId');
    const plantName = localStorage.getItem('selectedPlantName');
    if (!plantId || !plantName) {
        alert('Planta não selecionada.');
        return;
    }

    const newFolder: Omit<Folder, 'id'> = {
      name: newFolderName.trim(),
      parentId: parentFolder?.id || null,
      plantId,
      plantName,
      createdAt: new Date().toISOString(),
      createdBy: appUser.name,
    };
    
    try {
        await addDoc(collection(db, 'folders'), newFolder);
        fetchItems(); // Refetch all items to update the view
    } catch (error) {
        console.error("Error creating folder: ", error);
    } finally {
        setIsFolderCreateOpen(false);
        setNewFolderName('');
        setParentFolder(null);
    }
  };

  const handleMoveDocument = async () => {
    if (!movingDocument || !appUser) return;
    
    const docRef = doc(db, 'documents', movingDocument.id);
    const targetFolder = folders.find(f => f.id === targetFolderId);

    // If moving to root, the new owner is the current user.
    // If moving to a folder, the new owner is the folder's owner.
    const newOwner = targetFolder ? targetFolder.createdBy : appUser.name;
    
    try {
      await setDoc(docRef, { folderId: targetFolderId, createdBy: newOwner }, { merge: true });
      
      // Update local state to reflect the move
      setDocuments(docs => docs.map(d => 
        d.id === movingDocument.id ? { ...d, folderId: targetFolderId, createdBy: newOwner } : d
      ));
      toast({ title: 'Sucesso', description: `Arquivo movido e propriedade transferida para ${newOwner}.`});
    } catch (error) {
      console.error("Error moving document: ", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível mover o arquivo.'});
    } finally {
      setIsMoveDialogOpen(false);
      setMovingDocument(null);
    }
  };
  
  const handleShareDocument = async () => {
    if (!sharingDocument || !appUser || selectedUsersToShare.size === 0) {
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Nenhum usuário selecionado para compartilhar.',
      });
      return;
    }

    try {
      const sharePromises = Array.from(selectedUsersToShare).map(userId => {
        const userToShareWith = allUsers.find(u => u.id === userId);
        if (!userToShareWith) return Promise.resolve();

        const shareRecord = {
          documentId: sharingDocument.id,
          documentName: sharingDocument.name,
          documentUrl: sharingDocument.fileUrl,
          sharedAt: new Date().toISOString(),
          sharedById: appUser.id,
          sharedByName: appUser.name,
          sharedWithId: userToShareWith.id,
          sharedWithName: userToShareWith.name,
        };
        return addDoc(collection(db, 'shared-documents'), shareRecord);
      });

      await Promise.all(sharePromises);
      toast({
        title: 'Sucesso',
        description: `Documento compartilhado com ${selectedUsersToShare.size} usuário(s).`,
      });

    } catch (error) {
      console.error("Error sharing document: ", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível compartilhar o documento.' });
    } finally {
      setIsShareDialogOpen(false);
      setSharingDocument(null);
    }
  };

  const handleDeleteItem = async () => {
    if (!deletingItem) return;
    
    try {
      if (deletingItem.type === 'document') {
        if (deletingItem.path) {
          await deleteObject(ref(storage, deletingItem.path));
        }
        await deleteDoc(doc(db, 'documents', deletingItem.id));
      } else {
        const hasChildren = folders.some(f => f.parentId === deletingItem.id) || documents.some(d => d.folderId === deletingItem.id);
        if (hasChildren) {
            alert("Não é possível excluir uma pasta que não está vazia.");
            setIsDeleteAlertOpen(false);
            return;
        }
        await deleteDoc(doc(db, 'folders', deletingItem.id));
      }
      fetchItems();
    } catch(error) {
      console.error(`Error deleting ${deletingItem.type}:`, error);
    }
    
    setIsDeleteAlertOpen(false);
    setDeletingItem(null);
  };

  const FolderTree = ({ parentId }: { parentId: string | null }) => {
    const childFolders = folders.filter(f => f.parentId === parentId);
    const childDocuments = documents.filter(d => d.folderId === parentId);

    if (parentId !== null && childFolders.length === 0 && childDocuments.length === 0) {
        return <p className="text-sm text-muted-foreground pl-6 pt-2 pb-2">Esta pasta está vazia.</p>
    }

    return (
      <div className={parentId === null ? "" : "pl-6 relative before:absolute before:left-0 before:top-0 before:w-px before:h-full before:bg-border"}>
        {childFolders.map((folder) => {
          return (
            <div key={folder.id} className="relative before:absolute before:left-0 before:top-4 before:w-2 before:h-px before:bg-border">
              <Accordion type="single" collapsible defaultValue="item-1">
                <AccordionItem value="item-1" className="border-b-0">
                  <div className="flex items-center hover:bg-muted/50 rounded-md group">
                    <AccordionTrigger className="flex-1 px-2 py-2 text-left">
                      <div className="flex items-center gap-3">
                        <FolderIcon className="h-5 w-5 text-primary" />
                        <span className="font-medium">{folder.name}</span>
                        <span className="text-xs text-muted-foreground">({folder.createdBy})</span>
                      </div>
                    </AccordionTrigger>
                    <div className="flex items-center pr-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                        <Link href={`/dashboard/documents/form?folderId=${folder.id}`}>
                          <Upload className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openCreateFolderDialog(folder)}>
                        <FolderPlus className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setIsPermissionsOpen(true)}>
                        <Users className="h-4 w-4" />
                      </Button>
                      {(appUser?.profile === 'Administrador' || appUser?.name === folder.createdBy) && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDeleteDialog({ id: folder.id, type: 'folder', name: folder.name })}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <AccordionContent>
                    <FolderTree parentId={folder.id} />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          );
        })}
        {childDocuments.map((docItem) => {
          return (
            <div key={docItem.id} className="relative before:absolute before:left-0 before:top-4 before:w-2 before:h-px before:bg-border">
              <div className="flex items-center p-2 rounded-md hover:bg-muted/50 ml-2 group">
                <FileIcon className="h-5 w-5 mr-3 text-muted-foreground" />
                <div className="flex-1">
                  <p className="font-medium text-sm">{docItem.name}</p>
                  <p className="text-xs text-muted-foreground">{docItem.fileName} - {format(new Date(docItem.createdAt), 'dd/MM/yyyy')}</p>
                </div>
                <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openShareDialog(docItem)}>
                    <Share2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openMoveDialog(docItem)}>
                    <Move className="h-4 w-4" />
                  </Button>
                  <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                    <a href={docItem.fileUrl} target="_blank" rel="noopener noreferrer" title="Baixar">
                      <Download className="h-4 w-4" />
                    </a>
                  </Button>
                  {(appUser?.profile === 'Administrador' || appUser?.name === docItem.createdBy) && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDeleteDialog({ id: docItem.id, type: 'document', path: docItem.filePath, name: docItem.name })}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
          Documentos
        </h1>
        <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
          Gerencie e armazene seus documentos e mídias em pastas.
        </p>
      </header>
      
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Conteúdo</CardTitle>
            <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => openCreateFolderDialog(null)}>
                    <FolderPlus className="mr-2 h-4 w-4" />
                    Nova Pasta na Raiz
                </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-center">Carregando...</p>
          ) : (
            <FolderTree parentId={null} />
          )}
        </CardContent>
      </Card>
      
      <Dialog open={isFolderCreateOpen} onOpenChange={setIsFolderCreateOpen}>
        <DialogContent className="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Criar Nova Pasta</DialogTitle>
                <DialogDescription>
                    Digite o nome para a nova pasta {parentFolder ? `dentro de "${parentFolder.name}"` : 'na raiz'}.
                </DialogDescription>
            </DialogHeader>
            <div className="py-4">
                <Label htmlFor="folder-name">Nome da Pasta</Label>
                <Input id="folder-name" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} />
            </div>
            <DialogFooter>
                <Button variant="secondary" onClick={() => { setIsFolderCreateOpen(false); setParentFolder(null); }}>Cancelar</Button>
                <Button onClick={handleCreateFolder}>Criar</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isMoveDialogOpen} onOpenChange={setIsMoveDialogOpen}>
        <DialogContent className="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Mover Documento</DialogTitle>
                <DialogDescription>
                    Selecione a pasta de destino para o arquivo "{movingDocument?.name}".
                </DialogDescription>
            </DialogHeader>
            <div className="py-4">
                <Label htmlFor="target-folder">Mover Para</Label>
                <Select value={targetFolderId || ''} onValueChange={(value) => setTargetFolderId(value === 'root' ? null : value)}>
                    <SelectTrigger id="target-folder">
                        <SelectValue placeholder="Selecione uma pasta..." />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="root">Raiz</SelectItem>
                        {folders.map(folder => (
                            <SelectItem key={folder.id} value={folder.id} disabled={folder.id === movingDocument?.folderId}>
                                {folder.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            <DialogFooter>
                <Button variant="secondary" onClick={() => setIsMoveDialogOpen(false)}>Cancelar</Button>
                <Button onClick={handleMoveDocument}>Mover</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={isShareDialogOpen} onOpenChange={setIsShareDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Compartilhar Documento</DialogTitle>
            <DialogDescription>Selecione os usuários com quem você deseja compartilhar "{sharingDocument?.name}".</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label>Usuários</Label>
            <ScrollArea className="h-64 mt-2 border rounded-md">
              <div className="p-4 space-y-2">
                {allUsers.filter(u => u.id !== appUser?.id).map(user => (
                  <div key={user.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`user-${user.id}`}
                      onCheckedChange={(checked) => {
                        setSelectedUsersToShare(prev => {
                          const newSet = new Set(prev);
                          if (checked) {
                            newSet.add(user.id);
                          } else {
                            newSet.delete(user.id);
                          }
                          return newSet;
                        });
                      }}
                    />
                    <label
                      htmlFor={`user-${user.id}`}
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                    >
                      {user.name} <span className="text-xs text-muted-foreground">({user.email})</span>
                    </label>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsShareDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleShareDocument}>Compartilhar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isPermissionsOpen} onOpenChange={setIsPermissionsOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Gerenciar Permissões</DialogTitle>
            <DialogDescription>Controle quem pode visualizar, adicionar ou remover arquivos nesta pasta.</DialogDescription>
          </DialogHeader>
          <div className="py-4 max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Usuário</TableHead>
                  <TableHead className="text-center">Upload</TableHead>
                  <TableHead className="text-center">Download</TableHead>
                  <TableHead className="text-center">Exclusão</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {allUsers.map(user => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name} <span className="text-muted-foreground text-xs">({user.profile})</span></TableCell>
                    <TableCell className="text-center"><Checkbox /></TableCell>
                    <TableCell className="text-center"><Checkbox defaultChecked /></TableCell>
                    <TableCell className="text-center"><Checkbox /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
           <DialogFooter>
                <Button variant="secondary" onClick={() => setIsPermissionsOpen(false)}>Cancelar</Button>
                <Button>Salvar Permissões</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={setIsDeleteAlertOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o
              {deletingItem?.type === 'folder' ? 'a pasta' : 'o documento'} "{deletingItem?.name}".
              Pastas não vazias não podem ser excluídas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive hover:bg-destructive/90">
              Confirmar Exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

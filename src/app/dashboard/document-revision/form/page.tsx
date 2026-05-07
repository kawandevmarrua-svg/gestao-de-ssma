
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  query,
  where,
  getDoc,
} from 'firebase/firestore';
import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { auth, db, storage } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, Upload, Trash2, File as FileIcon } from 'lucide-react';
import Image from 'next/image';

type DocumentStatus = 'Em elaboração' | 'Aprovado' | 'Obsoleto';

interface Document {
  id: string;
  plantId: string;
  plantName: string;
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

const statusConfig: { [key in DocumentStatus]: {} } = {
  'Em elaboração': {},
  Aprovado: {},
  Obsoleto: {},
};

export default function DocumentFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const docId = searchParams.get('id');
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageTitle, setPageTitle] = useState('Cadastrar Novo Documento');
    const [editingDoc, setEditingDoc] = useState<Document | null>(null);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);

    const [formData, setFormData] = useState<Partial<Document>>({
        author: '',
        docNumber: '',
        docName: '',
        version: '1',
        revision: '0',
        status: 'Em elaboração',
    });
    const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
    const [attachmentPreview, setAttachmentPreview] = useState<string | null>(null);

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        if (!selectedPlantId || !selectedPlantName) {
            toast({
                title: 'Nenhuma planta selecionada',
                description: 'Por favor, selecione uma planta/projeto na tela de login.',
                variant: 'destructive'
            });
            router.push('/login');
            return;
        }
        setPlantId(selectedPlantId);
        setPlantName(selectedPlantName);

        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                const q = query(collection(db, 'users'), where('email', '==', currentUser.email));
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    setAppUser(querySnapshot.docs[0].data() as AppUser);
                }
            }
        });

        const fetchDocData = async (id: string) => {
            const docRef = doc(db, 'documents', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                const docData = { id: docSnap.id, ...docSnap.data() } as Document;
                setEditingDoc(docData);
                setFormData(docData);
                setAttachmentPreview(docData.attachmentUrl || null);
                setPageTitle('Editar Documento');
            } else {
                toast({ variant: 'destructive', title: 'Erro', description: 'Documento não encontrado.' });
                router.push('/dashboard/document-revision');
            }
        };

        if (docId) {
            fetchDocData(docId);
        } else if(appUser) {
            setFormData(prev => ({ ...prev, author: appUser.name }));
        }

        return () => unsubscribe();
    }, [docId, router, toast, appUser]);

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
          setAttachmentFile(file);
          const isImage = file.type.startsWith('image/');
          if (isImage) {
            setAttachmentPreview(URL.createObjectURL(file));
          } else {
            setAttachmentPreview(null);
          }
        }
    };
    
    const handleRemoveAttachment = () => {
        setAttachmentFile(null);
        setAttachmentPreview(null);
        if(editingDoc) {
          setFormData({...formData, attachmentUrl: undefined, attachmentName: undefined, attachmentPath: undefined});
        }
    };

    const addHistoryLog = async (action: string, documentName: string) => {
        if (!appUser) return;
        const newLog = {
          timestamp: new Date().toISOString(),
          userName: appUser.name,
          userEmail: appUser.email,
          userProfile: appUser.profile,
          action,
          documentName,
        };
        try {
            await addDoc(collection(db, 'document-history'), newLog);
        } catch (error) {
            console.error("Error adding history log:", error);
        }
    };

    const handleSaveDocument = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.docName || !appUser || !plantId || !plantName) {
          toast({ variant: 'destructive', title: 'Erro', description: 'O nome do documento é obrigatório e você precisa estar logado e com uma planta selecionada.'});
          return;
        }
        
        setIsSubmitting(true);
      
        try {
          const now = new Date().toISOString();
          let attachmentData: { url?: string, name?: string, path?: string } = {
            url: editingDoc?.attachmentUrl,
            name: editingDoc?.attachmentName,
            path: editingDoc?.attachmentPath,
          };
    
          if (attachmentFile) {
            const filePath = `document-attachments/${Date.now()}-${attachmentFile.name}`;
            const storageRef = ref(storage, filePath);
            await uploadBytes(storageRef, attachmentFile);
            const downloadURL = await getDownloadURL(storageRef);
            attachmentData = { url: downloadURL, name: attachmentFile.name, path: filePath };
          }
      
          if (editingDoc) {
            const updatedDoc = {
                ...editingDoc,
                ...formData,
                attachmentUrl: attachmentData.url,
                attachmentName: attachmentData.name,
                attachmentPath: attachmentData.path,
                lastModifiedAt: now,
                lastModifiedBy: appUser.name,
            };
            const docRef = doc(db, 'documents', editingDoc.id);
            await setDoc(docRef, updatedDoc);
            addHistoryLog('Documento Editado', updatedDoc.docName || '');
            toast({ title: 'Sucesso', description: 'Documento atualizado com sucesso.'});
          } else {
            const newDocData: Omit<Document, 'id'> = {
              plantId: plantId,
              plantName: plantName,
              createdAt: now,
              author: formData.author || appUser.name,
              lastModifiedAt: now,
              lastModifiedBy: appUser.name,
              docNumber: formData.docNumber || '',
              docName: formData.docName || '',
              version: formData.version || '1',
              revision: formData.revision || '0',
              status: formData.status || 'Em elaboração',
              attachmentUrl: attachmentData.url,
              attachmentName: attachmentData.name,
              attachmentPath: attachmentData.path,
            };
      
            await addDoc(collection(db, 'documents'), newDocData);
            addHistoryLog('Documento Criado', newDocData.docName!);
            toast({ title: 'Sucesso', description: 'Documento criado com sucesso.'});
          }
          
          router.push('/dashboard/document-revision');
      
        } catch (error) {
          console.error("Error saving document:", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro ao salvar o documento.'});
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
                        Preencha os campos abaixo para gerenciar o documento.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveDocument}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid grid-cols-2 gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="docName">Nome do Documento</Label>
                            <Input
                            id="docName"
                            value={formData.docName || ''}
                            onChange={(e) =>
                                setFormData({ ...formData, docName: e.target.value })
                            }
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="docNumber">Número do Documento</Label>
                            <Input
                            id="docNumber"
                            value={formData.docNumber || ''}
                            onChange={(e) =>
                                setFormData({ ...formData, docNumber: e.target.value })
                            }
                            />
                        </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="author">Autor</Label>
                            <Input
                            id="author"
                            value={formData.author || ''}
                            onChange={(e) =>
                                setFormData({ ...formData, author: e.target.value })
                            }
                            readOnly={!!editingDoc}
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="status">Status</Label>
                            <Select
                            value={formData.status}
                            onValueChange={(v: DocumentStatus) =>
                                setFormData({ ...formData, status: v })
                            }
                            >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(statusConfig) as DocumentStatus[]).map((s) => (
                                <SelectItem key={s} value={s}>
                                    {s}
                                </SelectItem>
                                ))}
                            </SelectContent>
                            </Select>
                        </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="version">Número da Versão</Label>
                            <Input
                            id="version"
                            value={formData.version || ''}
                            onChange={(e) =>
                                setFormData({ ...formData, version: e.target.value })
                            }
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="revision">Número da Revisão</Label>
                            <Input
                            id="revision"
                            value={formData.revision || ''}
                            onChange={(e) =>
                                setFormData({ ...formData, revision: e.target.value })
                            }
                            />
                        </div>
                        </div>
                        <div className="grid items-center gap-1.5">
                        <Label htmlFor="attachment">Anexo</Label>
                        <Input
                            id="attachment"
                            type="file"
                            className="hidden"
                            onChange={handleFileChange}
                        />
                        <div className="flex items-center gap-4">
                            <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                                document.getElementById('attachment')?.click()
                            }
                            >
                            <Upload className="mr-2 h-4 w-4" />
                            {attachmentFile || attachmentPreview ? 'Alterar Anexo' : 'Carregar Anexo'}
                            </Button>
                            {(attachmentPreview || attachmentFile) && (
                            <div className="flex items-center gap-2">
                                {attachmentPreview?.startsWith('data:image') || attachmentPreview?.startsWith('blob') ? (
                                <Image
                                    src={attachmentPreview}
                                    alt="Preview"
                                    width={40}
                                    height={40}
                                    className="rounded-md object-cover"
                                    data-ai-hint="attachment preview"
                                />
                                ) : (
                                <FileIcon className="h-6 w-6 text-muted-foreground" />
                                )}
                                <span className="text-sm text-muted-foreground truncate max-w-xs">
                                {attachmentFile?.name || formData.attachmentName}
                                </span>
                                <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={handleRemoveAttachment}
                                >
                                <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </div>
                            )}
                        </div>
                        </div>
                        <div className="flex justify-end gap-4 pt-4 border-t">
                            <Button variant="secondary" onClick={() => router.back()}>Cancelar</Button>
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

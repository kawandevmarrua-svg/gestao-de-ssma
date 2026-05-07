
'use client';

import React, { useState, useEffect } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  query,
  where,
} from 'firebase/firestore';
import {
  ref,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';
import { auth, db, storage } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from "@/hooks/use-toast";
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Upload, File as FileIcon } from 'lucide-react';
import Image from 'next/image';

interface AppUser {
  name: string;
  email: string;
  profile: string;
}

export default function DocumentFormPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const folderId = searchParams.get('folderId') || null;
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [appUser, setAppUser] = useState<AppUser | null>(null);
    const [plantId, setPlantId] = useState<string | null>(null);
    const [plantName, setPlantName] = useState<string | null>(null);

    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
    const [attachmentPreview, setAttachmentPreview] = useState<string | null>(null);

    useEffect(() => {
        const selectedPlantId = localStorage.getItem('selectedPlantId');
        const selectedPlantName = localStorage.getItem('selectedPlantName');
        if (!selectedPlantId || !selectedPlantName) {
            toast({
                title: 'Nenhuma planta selecionada',
                description: 'Por favor, selecione uma planta/projeto.',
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

        return () => unsubscribe();
    }, [router, toast]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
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
    
    const handleSaveDocument = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name || !attachmentFile || !appUser || !plantId || !plantName) {
          toast({ variant: 'destructive', title: 'Erro', description: 'O nome do documento e o anexo são obrigatórios.'});
          return;
        }
        
        setIsSubmitting(true);
      
        try {
          const now = new Date().toISOString();
          const filePath = `documents/${folderId || 'root'}/${Date.now()}-${attachmentFile.name}`;
          const storageRef = ref(storage, filePath);
          await uploadBytes(storageRef, attachmentFile);
          const downloadURL = await getDownloadURL(storageRef);

          const newDocData = {
            plantId,
            plantName,
            name,
            description,
            createdAt: now,
            createdBy: appUser.name,
            fileUrl: downloadURL,
            fileName: attachmentFile.name,
            filePath: filePath,
            fileType: attachmentFile.type,
            folderId: folderId,
          };
      
          await addDoc(collection(db, 'documents'), newDocData);
          toast({ title: 'Sucesso', description: 'Documento enviado com sucesso.'});
          
          router.push(`/dashboard/documents${folderId ? `?folderId=${folderId}` : ''}`);
      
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
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Adicionar Novo Documento</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Preencha os campos abaixo para adicionar um novo documento.
                    </p>
                </div>
            </header>
            <form onSubmit={handleSaveDocument}>
                <Card>
                    <CardContent className="pt-6 space-y-6">
                        <div className="grid gap-1.5">
                            <Label htmlFor="name">Nome do Documento</Label>
                            <Input
                            id="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Ex: Certificado de Brigada de Incêndio"
                            />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="description">Descrição (Opcional)</Label>
                            <Textarea
                            id="description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Adicione uma breve descrição sobre o documento..."
                            />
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
                            Carregar Arquivo
                            </Button>
                            {(attachmentPreview || attachmentFile) && (
                            <div className="flex items-center gap-2">
                                {attachmentPreview ? (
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
                                {attachmentFile?.name}
                                </span>
                            </div>
                            )}
                        </div>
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


'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { format, parseISO, startOfToday, differenceInDays } from 'date-fns';

type DeliveryReason = 'Aquisição' | 'Reposição' | 'Extravio';
type PreviousItemReturnedStatus = 'Sim' | 'Não' | 'NA';
type NextReplacementStatus = 'Vencido' | 'Vence em 7 dias' | 'Vence em 30 dias' | 'Vigente';

interface Delivery {
  id: string;
  itemId: string;
  itemDescription: string;
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  quantity: number;
  deliveryDate: string;
  deliveryReason: DeliveryReason;
  nextReplacementDate: string | null;
  previousItemReturned: PreviousItemReturnedStatus | null;
  returnReason?: string;
  deliveredBy: string;
}

const getNextReplacementStatus = (dateString: string | null): { text: NextReplacementStatus; color: string } | null => {
    if (!dateString) return null;
    const today = startOfToday();
    const replacementDate = parseISO(dateString);
    const daysRemaining = differenceInDays(replacementDate, today);

    if (daysRemaining < 0) return { text: 'Vencido', color: 'bg-red-500 text-white' };
    if (daysRemaining <= 7) return { text: 'Vence em 7 dias', color: 'bg-orange-500 text-white' };
    if (daysRemaining <= 30) return { text: 'Vence em 30 dias', color: 'bg-yellow-400 text-black' };
    return { text: 'Vigente', color: 'bg-green-500 text-white' };
};

export default function DeliveryDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const deliveryId = params.id as string;

    const [delivery, setDelivery] = useState<Delivery | null>(null);
    const [loading, setLoading] = useState(true);

    const formatUTCDate = (dateString: string | null | undefined) => {
        if (!dateString) return 'N/A';
        const date = new Date(dateString);
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    useEffect(() => {
        const fetchDelivery = async () => {
            if (!deliveryId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'stock-deliveries', deliveryId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setDelivery({ id: docSnap.id, ...docSnap.data() } as Delivery);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Registro de entrega não encontrado.' });
                    router.push('/dashboard/stock-control');
                }
            } catch (error) {
                console.error("Error fetching delivery:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados da entrega.' });
            } finally {
                setLoading(false);
            }
        };

        fetchDelivery();
    }, [deliveryId, router, toast]);

    if (loading) {
        return <div className="flex justify-center items-center h-full"><p>Carregando...</p></div>;
    }

    if (!delivery) {
        return null;
    }

    const replacementStatus = getNextReplacementStatus(delivery.nextReplacementDate);

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes da Entrega</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas sobre a entrega selecionada.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <CardTitle>{delivery.itemDescription}</CardTitle>
                    <CardDescription>Para: {delivery.employeeName}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 pt-4 text-sm">
                    <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-1"><Label className="font-semibold">Quantidade:</Label><p>{delivery.quantity}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Função:</Label><p>{delivery.employeeRole}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Data da Entrega:</Label><p>{formatUTCDate(delivery.deliveryDate)}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Próxima Troca:</Label><p>{formatUTCDate(delivery.nextReplacementDate)}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Motivo:</Label><p>{delivery.deliveryReason}</p></div>
                        <div className="space-y-1"><Label className="font-semibold">Entregue por:</Label><p>{delivery.deliveredBy}</p></div>
                         <div className="space-y-1"><Label className="font-semibold">Status da Troca:</Label>
                            <div>
                                {replacementStatus ? (
                                    <Badge className={replacementStatus.color}>{replacementStatus.text}</Badge>
                                ) : (
                                    <Badge variant="secondary">N/A</Badge>
                                )}
                            </div>
                        </div>
                    </div>

                    {delivery.deliveryReason === 'Reposição' && (
                        <>
                            <hr />
                            <div className="space-y-2">
                                <Label className="font-semibold">Item Anterior Devolvido:</Label>
                                <p>{delivery.previousItemReturned ?? 'N/A'}</p>
                            </div>
                            {delivery.previousItemReturned === 'Não' && (
                                <div className="space-y-2">
                                    <Label className="font-semibold">Motivo da Não Devolução:</Label>
                                    <p className="whitespace-pre-wrap">{delivery.returnReason || 'Não informado'}</p>
                                </div>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

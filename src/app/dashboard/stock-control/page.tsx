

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
import { PlusCircle, AlertTriangle, MoreHorizontal, Package, History, Edit, Download, PackageCheck, ArrowUpDown, X, Calendar as CalendarIcon, PackagePlus, Trash2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format, parseISO, getYear, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { collection, getDocs, query, where, orderBy, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import * as XLSX from 'xlsx';
import Link from 'next/link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { onAuthStateChanged } from 'firebase/auth';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';


interface StockItem {
  id: string;
  plantId: string;
  description: string;
  category: string;
  ca: string;
  serialNumber: string;
  brand: string;
  stock: number;
  minStock: number;
  validity: string | null;
}

interface Delivery {
  id: string;
  plantId: string;
  itemId: string;
  itemDescription: string;
  deliveryDate: string;
  deliveredBy: string;
  employeeName: string;
  quantity: number;
  nextReplacementDate: string | null;
}

interface StockReceipt {
  id: string;
  plantId: string;
  itemId: string;
  itemDescription: string;
  quantityReceived: number;
  receiptDate: string;
  receivedBy: string;
  createdBy: string;
}

export default function StockControlPage() {
  const [items, setItems] = useState<StockItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [receipts, setReceipts] = useState<StockReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const { toast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [deliveryCurrentPage, setDeliveryCurrentPage] = useState(1);
  const [receiptCurrentPage, setReceiptCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;
  const DELIVERIES_PER_PAGE = 5;
  const RECEIPTS_PER_PAGE = 5;
  
  const [categoryChartFilters, setCategoryChartFilters] = useState({
    year: 'all',
    month: 'all'
  });

  const [deliveryFilters, setDeliveryFilters] = useState({
    deliveredBy: '',
    itemDescription: '',
    employeeName: '',
    dateRange: undefined as DateRange | undefined,
  });

  const [receiptFilters, setReceiptFilters] = useState({
    receivedBy: '',
    itemDescription: '',
    dateRange: undefined as DateRange | undefined,
  });

  const [itemSortConfig, setItemSortConfig] = useState<{ key: keyof StockItem | null; direction: 'ascending' | 'descending' }>({
    key: 'description',
    direction: 'ascending',
  });

  const [deliverySortConfig, setDeliverySortConfig] = useState<{ key: keyof Delivery | null; direction: 'ascending' | 'descending' }>({
    key: 'deliveryDate',
    direction: 'descending',
  });
  
  const [receiptSortConfig, setReceiptSortConfig] = useState<{ key: keyof StockReceipt | null; direction: 'ascending' | 'descending' }>({
    key: 'receiptDate',
    direction: 'descending',
  });

  const [isReceiptDeleteAlertOpen, setIsReceiptDeleteAlertOpen] = useState(false);
  const [deletingReceipt, setDeletingReceipt] = useState<StockReceipt | null>(null);

  const [isDeliveryDeleteAlertOpen, setIsDeliveryDeleteAlertOpen] = useState(false);
  const [deletingDelivery, setDeletingDelivery] = useState<Delivery | null>(null);
  
  const [isItemDeleteAlertOpen, setIsItemDeleteAlertOpen] = useState(false);
  const [deletingItem, setDeletingItem] = useState<StockItem | null>(null);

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
      const plantId = localStorage.getItem('selectedPlantId');
      if (!plantId && userProfile !== 'Administrador') {
          setLoading(false);
          return;
      }

      try {
        let itemsQuery, deliveriesQuery, receiptsQuery;
        if (userProfile === 'Administrador') {
            itemsQuery = getDocs(collection(db, 'stock-items'));
            deliveriesQuery = getDocs(collection(db, 'stock-deliveries'));
            receiptsQuery = getDocs(collection(db, 'stock-receipts'));
        } else {
            itemsQuery = getDocs(query(collection(db, 'stock-items'), where('plantId', '==', plantId)));
            deliveriesQuery = getDocs(query(collection(db, 'stock-deliveries'), where('plantId', '==', plantId)));
            receiptsQuery = getDocs(query(collection(db, 'stock-receipts'), where('plantId', '==', plantId)));
        }

        const [itemsSnapshot, categoriesSnapshot, deliveriesSnapshot, receiptsSnapshot] = await Promise.all([
          itemsQuery,
          getDocs(collection(db, 'stock-categories')),
          deliveriesQuery,
          receiptsQuery,
        ]);

        const fetchedItems: StockItem[] = [];
        itemsSnapshot.forEach(doc => fetchedItems.push({ id: doc.id, ...doc.data() } as StockItem));
        setItems(fetchedItems);
        
        const fetchedCategories: string[] = [];
        categoriesSnapshot.forEach(doc => fetchedCategories.push(doc.data().name));
        setCategories(fetchedCategories);

        const fetchedDeliveries: Delivery[] = [];
        deliveriesSnapshot.forEach(doc => fetchedDeliveries.push({ id: doc.id, ...doc.data() } as Delivery));
        setDeliveries(fetchedDeliveries.sort((a,b) => new Date(b.deliveryDate).getTime() - new Date(a.deliveryDate).getTime()));

        const fetchedReceipts: StockReceipt[] = [];
        receiptsSnapshot.forEach(doc => fetchedReceipts.push({ id: doc.id, ...doc.data() } as StockReceipt));
        setReceipts(fetchedReceipts.sort((a,b) => new Date(b.receiptDate).getTime() - new Date(a.receiptDate).getTime()));

      } catch (error) {
        console.error("Error fetching initial data: ", error);
      } finally {
        setLoading(false);
      }
    };

    if (userProfile !== null) {
        fetchInitialData();
    }
    
    return () => unsubscribe();
  }, [userProfile]);

  const openReceiptDeleteDialog = (receipt: StockReceipt) => {
    setDeletingReceipt(receipt);
    setIsReceiptDeleteAlertOpen(true);
  };

  const openDeliveryDeleteDialog = (delivery: Delivery) => {
    setDeletingDelivery(delivery);
    setIsDeliveryDeleteAlertOpen(true);
  };
  
  const openItemDeleteDialog = (item: StockItem) => {
    setDeletingItem(item);
    setIsItemDeleteAlertOpen(true);
  };
  
  const handleDeleteReceipt = async () => {
      if (!deletingReceipt) return;
  
      const itemToUpdate = items.find(i => i.id === deletingReceipt.itemId);
      if (!itemToUpdate) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Item de estoque original não encontrado.'});
          return;
      }
  
      const newStock = itemToUpdate.stock - deletingReceipt.quantityReceived;
      if (newStock < 0) {
          toast({ variant: 'destructive', title: 'Atenção', description: 'A exclusão resultaria em estoque negativo. Operação cancelada.' });
          return;
      }
  
      try {
          const itemDocRef = doc(db, 'stock-items', itemToUpdate.id);
          await setDoc(itemDocRef, { stock: newStock }, { merge: true });
          
          await deleteDoc(doc(db, 'stock-receipts', deletingReceipt.id));
  
          setItems(items.map(i => i.id === itemToUpdate.id ? { ...i, stock: newStock } : i));
          setReceipts(receipts.filter(r => r.id !== deletingReceipt.id));
  
          toast({ title: 'Sucesso', description: 'Registro de recebimento excluído e estoque atualizado.' });
      } catch (error) {
          console.error("Error deleting receipt: ", error);
          toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir o registro.' });
      } finally {
          setIsReceiptDeleteAlertOpen(false);
          setDeletingReceipt(null);
      }
  };

  const handleDeleteDelivery = async () => {
    if (!deletingDelivery) return;

    const itemToUpdate = items.find(i => i.id === deletingDelivery.itemId);
    if (!itemToUpdate) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Item de estoque original não encontrado.' });
      return;
    }

    const newStock = itemToUpdate.stock + deletingDelivery.quantity;

    try {
      const itemDocRef = doc(db, 'stock-items', itemToUpdate.id);
      await setDoc(itemDocRef, { stock: newStock }, { merge: true });

      await deleteDoc(doc(db, 'stock-deliveries', deletingDelivery.id));

      setItems(items.map(i => (i.id === itemToUpdate.id ? { ...i, stock: newStock } : i)));
      setDeliveries(deliveries.filter(d => d.id !== deletingDelivery.id));

      toast({ title: 'Sucesso', description: 'Registro de entrega excluído e estoque atualizado.' });
    } catch (error) {
      console.error("Error deleting delivery: ", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir o registro de entrega.' });
    } finally {
      setIsDeliveryDeleteAlertOpen(false);
      setDeletingDelivery(null);
    }
  };
  
  const handleDeleteItem = async () => {
    if (!deletingItem) return;

    // Check for dependencies
    const hasDeliveries = deliveries.some(d => d.itemId === deletingItem.id);
    const hasReceipts = receipts.some(r => r.itemId === deletingItem.id);

    if (hasDeliveries || hasReceipts) {
        toast({
            variant: 'destructive',
            title: 'Exclusão não permitida',
            description: 'Este item possui registros de entrada ou saída e não pode ser excluído.',
        });
        setIsItemDeleteAlertOpen(false);
        return;
    }

    try {
        await deleteDoc(doc(db, 'stock-items', deletingItem.id));
        setItems(items.filter(i => i.id !== deletingItem.id));
        toast({ title: 'Sucesso', description: 'Item excluído com sucesso.' });
    } catch (error) {
        console.error("Error deleting item: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir o item.' });
    } finally {
        setIsItemDeleteAlertOpen(false);
        setDeletingItem(null);
    }
  };
  
  const handleCategoryChartFilterChange = (filterName: keyof typeof categoryChartFilters, value: string) => {
    setCategoryChartFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const handleDeliveryFilterChange = (filterName: keyof typeof deliveryFilters, value: string | DateRange | undefined) => {
    setDeliveryFilters(prev => ({ ...prev, [filterName]: value }));
    setDeliveryCurrentPage(1);
  };
  
  const handleReceiptFilterChange = (filterName: keyof typeof receiptFilters, value: string | DateRange | undefined) => {
    setReceiptFilters(prev => ({ ...prev, [filterName]: value }));
    setReceiptCurrentPage(1);
  };

  const clearDeliveryFilters = () => {
    setDeliveryFilters({ deliveredBy: '', itemDescription: '', employeeName: '', dateRange: undefined });
    setDeliveryCurrentPage(1);
  };
  
  const clearReceiptFilters = () => {
    setReceiptFilters({ receivedBy: '', itemDescription: '', dateRange: undefined });
    setReceiptCurrentPage(1);
  };

  const chartYears = useMemo(() => {
    const years = new Set(deliveries.map(d => getYear(parseISO(d.deliveryDate))));
    return Array.from(years).sort((a,b) => b - a);
  }, [deliveries]);

  const lowStockCount = useMemo(() => items.filter(item => item.stock <= item.minStock).length, [items]);
  
  const requestItemSort = (key: keyof StockItem) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (itemSortConfig.key === key && itemSortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setItemSortConfig({ key, direction });
  };
  
  const requestDeliverySort = (key: keyof Delivery) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (deliverySortConfig.key === key && deliverySortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setDeliverySortConfig({ key, direction });
  };
  
  const requestReceiptSort = (key: keyof StockReceipt) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (receiptSortConfig.key === key && receiptSortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setReceiptSortConfig({ key, direction });
  };

  const filteredItems = useMemo(() => {
    let sortableItems = [...items];
    if (itemSortConfig.key) {
      sortableItems.sort((a, b) => {
        if (a[itemSortConfig.key!] < b[itemSortConfig.key!]) {
          return itemSortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (a[itemSortConfig.key!] > b[itemSortConfig.key!]) {
          return itemSortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    }

    if (!searchTerm) {
      return sortableItems;
    }
    return sortableItems.filter(item =>
      item.description.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [items, searchTerm, itemSortConfig]);
  
  const paginatedItems = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredItems.slice(startIndex, endIndex);
  }, [filteredItems, currentPage]);

  const totalPages = Math.ceil(filteredItems.length / ITEMS_PER_PAGE);
  
  const filteredDeliveries = useMemo(() => {
    return deliveries.filter(delivery => {
      const deliveredByMatch = deliveryFilters.deliveredBy === '' || (delivery.deliveredBy && delivery.deliveredBy.toLowerCase().includes(deliveryFilters.deliveredBy.toLowerCase()));
      const itemMatch = deliveryFilters.itemDescription === '' || (delivery.itemDescription && delivery.itemDescription.toLowerCase().includes(deliveryFilters.itemDescription.toLowerCase()));
      const employeeMatch = deliveryFilters.employeeName === '' || (delivery.employeeName && delivery.employeeName.toLowerCase().includes(deliveryFilters.employeeName.toLowerCase()));
      
      let dateMatch = true;
      if (deliveryFilters.dateRange?.from) {
        const deliveryDate = parseISO(delivery.deliveryDate);
        const toDate = deliveryFilters.dateRange.to ? new Date(deliveryFilters.dateRange.to.getTime() + 86400000 - 1) : deliveryFilters.dateRange.from; // include the whole day
        dateMatch = isWithinInterval(deliveryDate, { start: deliveryFilters.dateRange.from, end: toDate });
      }
      return deliveredByMatch && itemMatch && employeeMatch && dateMatch;
    });
  }, [deliveries, deliveryFilters]);

  const sortedDeliveries = useMemo(() => {
    let sortableItems = [...filteredDeliveries];
    if (deliverySortConfig.key) {
      sortableItems.sort((a, b) => {
        if (a[deliverySortConfig.key!] < b[deliverySortConfig.key!]) {
          return deliverySortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (a[deliverySortConfig.key!] > b[deliverySortConfig.key!]) {
          return deliverySortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableItems;
  }, [filteredDeliveries, deliverySortConfig]);

  const paginatedDeliveries = useMemo(() => {
    const startIndex = (deliveryCurrentPage - 1) * DELIVERIES_PER_PAGE;
    const endIndex = startIndex + DELIVERIES_PER_PAGE;
    return sortedDeliveries.slice(startIndex, endIndex);
  }, [sortedDeliveries, deliveryCurrentPage]);

  const totalDeliveryPages = Math.ceil(sortedDeliveries.length / DELIVERIES_PER_PAGE);
  
  const filteredReceipts = useMemo(() => {
    return receipts.filter(receipt => {
      const receivedByMatch = receiptFilters.receivedBy === '' || (receipt.receivedBy && receipt.receivedBy.toLowerCase().includes(receiptFilters.receivedBy.toLowerCase()));
      const itemMatch = receiptFilters.itemDescription === '' || (receipt.itemDescription && receipt.itemDescription.toLowerCase().includes(receiptFilters.itemDescription.toLowerCase()));
      
      let dateMatch = true;
      if (receiptFilters.dateRange?.from) {
        const receiptDate = parseISO(receipt.receiptDate);
        const toDate = receiptFilters.dateRange.to ? new Date(receiptFilters.dateRange.to.getTime() + 86400000 - 1) : receiptFilters.dateRange.from;
        dateMatch = isWithinInterval(receiptDate, { start: receiptFilters.dateRange.from, end: toDate });
      }
      return receivedByMatch && itemMatch && dateMatch;
    });
  }, [receipts, receiptFilters]);
  
  const sortedReceipts = useMemo(() => {
    let sortableItems = [...filteredReceipts];
    if (receiptSortConfig.key) {
      sortableItems.sort((a, b) => {
        if (a[receiptSortConfig.key!] < b[receiptSortConfig.key!]) {
          return receiptSortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (a[receiptSortConfig.key!] > b[receiptSortConfig.key!]) {
          return receiptSortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableItems;
  }, [filteredReceipts, receiptSortConfig]);

  const paginatedReceipts = useMemo(() => {
    const startIndex = (receiptCurrentPage - 1) * RECEIPTS_PER_PAGE;
    const endIndex = startIndex + RECEIPTS_PER_PAGE;
    return sortedReceipts.slice(startIndex, endIndex);
  }, [sortedReceipts, receiptCurrentPage]);

  const totalReceiptPages = Math.ceil(sortedReceipts.length / RECEIPTS_PER_PAGE);

  const categoryColors: { [key: string]: string } = useMemo(() => {
    return categories.reduce((acc, cat, index) => {
      acc[cat] = `hsl(var(--chart-${(index % 5) + 1}))`;
      return acc;
    }, {} as { [key: string]: string });
  }, [categories]);

  const deliveriesByCategoryPerMonth = useMemo(() => {
    const months: { [key: string]: { month: string; [key: string]: any } } = {};
    const itemMap = new Map(items.map(item => [item.id, item]));
    
    const filteredDeliveries = deliveries.filter(delivery => {
        const recordDate = parseISO(delivery.deliveryDate);
        const yearMatch = categoryChartFilters.year === 'all' || getYear(recordDate).toString() === categoryChartFilters.year;
        const monthMatch = categoryChartFilters.month === 'all' || (recordDate.getMonth() + 1).toString() === categoryChartFilters.month;
        return yearMatch && monthMatch;
    });

    filteredDeliveries.forEach(delivery => {
        const item = itemMap.get(delivery.itemId);
        if (!item) return;

        const monthKey = format(parseISO(delivery.deliveryDate), 'yyyy-MM');
        if (!months[monthKey]) {
            months[monthKey] = {
                month: format(parseISO(delivery.deliveryDate), 'MMM/yy', { locale: ptBR }),
            };
            categories.forEach(cat => {
              months[monthKey][cat] = 0;
            });
        }
        months[monthKey][item.category] = (months[monthKey][item.category] || 0) + delivery.quantity;
    });

    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
  }, [deliveries, items, categories, categoryChartFilters]);

  const formatUTCDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const handleDownloadItemsExcel = () => {
    const dataToExport = items.map(item => ({
      'Descrição': item.description,
      'Categoria': item.category,
      'CA': item.ca,
      'Marca': item.brand,
      'Número/Modelo': item.serialNumber,
      'Estoque Atual': item.stock,
      'Estoque Mínimo': item.minStock,
      'Validade': formatUTCDate(item.validity),
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Itens de Estoque');
    XLSX.writeFile(workbook, 'itens_de_estoque.xlsx');
  };
  
  const handleDownloadDeliveriesExcel = () => {
    const dataToExport = sortedDeliveries.map(delivery => ({
      'Data': formatUTCDate(delivery.deliveryDate),
      'Entregue por': delivery.deliveredBy,
      'Item': delivery.itemDescription,
      'Quantidade': delivery.quantity,
      'Funcionário': delivery.employeeName,
      'Próxima Troca': formatUTCDate(delivery.nextReplacementDate),
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Historico de Entregas');
    XLSX.writeFile(workbook, 'historico_de_entregas.xlsx');
  };
  
  const handleDownloadReceiptsExcel = () => {
    const dataToExport = sortedReceipts.map(receipt => ({
      'Data': formatUTCDate(receipt.receiptDate),
      'Recebido por': receipt.receivedBy,
      'Item': receipt.itemDescription,
      'Quantidade': receipt.quantityReceived,
      'Registrado por': receipt.createdBy,
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Historico de Recebimentos');
    XLSX.writeFile(workbook, 'historico_de_recebimentos.xlsx');
  };


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Controle de Estoque</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Gerencie os equipamentos de segurança.</p>
        </div>
        <div className="flex items-center gap-2">
            <Button asChild variant="outline">
              <Link href="/dashboard/stock-control/receipt/form">
                <PackagePlus className="mr-2 h-4 w-4" />
                Registrar Recebimento
              </Link>
            </Button>
            <Button asChild>
              <Link href="/dashboard/stock-control/item/form">
                <PlusCircle className="mr-2 h-4 w-4" />
                Adicionar Item
              </Link>
            </Button>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total de Itens</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{items.length}</div>
            <p className="text-xs text-muted-foreground">Tipos de itens diferentes em estoque.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Itens em Alerta</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{lowStockCount}</div>
            <p className="text-xs text-muted-foreground">Itens abaixo da quantidade mínima.</p>
          </CardContent>
        </Card>
         <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Entregas Realizadas</CardTitle>
            <History className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{deliveries.length}</div>
            <p className="text-xs text-muted-foreground">Total de entregas registradas</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>Itens em Estoque</CardTitle>
              <CardDescription>Lista de todos os materiais de segurança cadastrados.</CardDescription>
            </div>
            <div className="flex items-center gap-4">
              <Input 
                  placeholder="Buscar por descrição..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full max-w-sm"
              />
              <Button variant="outline" onClick={handleDownloadItemsExcel}>
                <Download className="mr-2 h-4 w-4" />
                Baixar Excel
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Button variant="ghost" onClick={() => requestItemSort('description')}>
                    Descrição <ArrowUpDown className="ml-2 h-4 w-4" />
                  </Button>
                </TableHead>
                <TableHead>Marca</TableHead>
                <TableHead>Número / Modelo</TableHead>
                <TableHead>CA</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Estoque</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                 <TableRow><TableCell colSpan={7} className="text-center">Carregando itens...</TableCell></TableRow>
              ) : paginatedItems.map((item) => (
                <TableRow key={item.id} className={item.stock <= item.minStock ? 'bg-destructive/10' : ''}>
                  <TableCell className="font-medium">{item.description}</TableCell>
                  <TableCell>{item.brand || 'N/A'}</TableCell>
                  <TableCell>{item.serialNumber || 'N/A'}</TableCell>
                  <TableCell>{item.ca || 'N/A'}</TableCell>
                  <TableCell><Badge variant="secondary">{item.category}</Badge></TableCell>
                  <TableCell>
                    <span className={item.stock <= item.minStock ? 'text-destructive font-bold' : ''}>
                        {item.stock}
                    </span>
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
                          <Link href={`/dashboard/stock-control/delivery/form?itemId=${item.id}`}>
                            <PackageCheck className="mr-2 h-4 w-4" />
                            Entregar
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/dashboard/stock-control/item/form?id=${item.id}`}>
                            <Edit className="mr-2 h-4 w-4" />
                            Editar
                          </Link>
                        </DropdownMenuItem>
                        {userProfile === 'Administrador' && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => openItemDeleteDialog(item)} className="text-destructive">
                                    <Trash2 className="mr-2 h-4 w-4" /> Excluir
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
      
       <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
              <div>
                  <CardTitle>Histórico de Recebimentos</CardTitle>
                  <CardDescription>Registros de todos os materiais recebidos.</CardDescription>
              </div>
              <Button variant="outline" onClick={handleDownloadReceiptsExcel}>
                <Download className="mr-2 h-4 w-4" />
                Baixar Excel
              </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-6 p-4 border rounded-lg bg-muted/50">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <Input placeholder="Filtrar por Recebedor..." value={receiptFilters.receivedBy} onChange={e => handleReceiptFilterChange('receivedBy', e.target.value)} />
              <Input placeholder="Filtrar por Item..." value={receiptFilters.itemDescription} onChange={e => handleReceiptFilterChange('itemDescription', e.target.value)} />
              <Popover>
                <PopoverTrigger asChild>
                  <Button id="receipt-date" variant={"outline"} className={cn("w-full justify-start text-left font-normal", !receiptFilters.dateRange && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {receiptFilters.dateRange?.from ? (
                      receiptFilters.dateRange.to ? (
                        <>{format(receiptFilters.dateRange.from, "LLL dd, y")} - {format(receiptFilters.dateRange.to, "LLL dd, y")}</>
                      ) : (
                        format(receiptFilters.dateRange.from, "LLL dd, y")
                      )
                    ) : (
                      <span>Filtrar por período...</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={receiptFilters.dateRange?.from}
                    selected={receiptFilters.dateRange}
                    onSelect={date => handleReceiptFilterChange('dateRange', date)}
                    numberOfMonths={2}
                  />
                </PopoverContent>
              </Popover>
              <Button variant="ghost" onClick={clearReceiptFilters}><X className="mr-2 h-4 w-4" />Limpar Filtros</Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestReceiptSort('receiptDate')}>Data <ArrowUpDown className="ml-2 h-4 w-4" /></Button>
                </TableHead>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestReceiptSort('itemDescription')}>Item <ArrowUpDown className="ml-2 h-4 w-4" /></Button>
                </TableHead>
                <TableHead>Quantidade</TableHead>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestReceiptSort('receivedBy')}>Recebido por <ArrowUpDown className="ml-2 h-4 w-4" /></Button>
                </TableHead>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestReceiptSort('createdBy')}>Registrado por <ArrowUpDown className="ml-2 h-4 w-4" /></Button>
                </TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                  <TableRow><TableCell colSpan={6} className="text-center">Carregando...</TableCell></TableRow>
              ) : paginatedReceipts.length > 0 ? (
                paginatedReceipts.map((receipt) => (
                  <TableRow key={receipt.id}>
                    <TableCell>{formatUTCDate(receipt.receiptDate)}</TableCell>
                    <TableCell className="font-medium">{receipt.itemDescription}</TableCell>
                    <TableCell>{receipt.quantityReceived}</TableCell>
                    <TableCell>{receipt.receivedBy}</TableCell>
                    <TableCell>{receipt.createdBy}</TableCell>
                    <TableCell className="text-right">
                      {userProfile === 'Administrador' && (
                        <Button variant="ghost" size="icon" onClick={() => openReceiptDeleteDialog(receipt)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow><TableCell colSpan={6} className="h-24 text-center">Nenhum recebimento registrado.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
            <span className="text-sm text-muted-foreground">Página {receiptCurrentPage} de {totalReceiptPages}</span>
            <Button variant="outline" onClick={() => setReceiptCurrentPage(p => Math.max(p - 1, 1))} disabled={receiptCurrentPage === 1}>Anterior</Button>
            <Button variant="outline" onClick={() => setReceiptCurrentPage(p => Math.min(p + 1, totalReceiptPages))} disabled={receiptCurrentPage === totalReceiptPages}>Próximo</Button>
        </CardFooter>
      </Card>
      
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
              <div>
                  <CardTitle>Histórico de Saídas (Entregas)</CardTitle>
                  <CardDescription>Registros de todos os materiais entregues aos funcionários.</CardDescription>
              </div>
              <Button variant="outline" onClick={handleDownloadDeliveriesExcel}>
                <Download className="mr-2 h-4 w-4" />
                Baixar Excel
              </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-6 p-4 border rounded-lg bg-muted/50">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
              <Input placeholder="Filtrar por Entregue por..." value={deliveryFilters.deliveredBy} onChange={e => handleDeliveryFilterChange('deliveredBy', e.target.value)} />
              <Input placeholder="Filtrar por Item..." value={deliveryFilters.itemDescription} onChange={e => handleDeliveryFilterChange('itemDescription', e.target.value)} />
              <Input placeholder="Filtrar por Funcionário..." value={deliveryFilters.employeeName} onChange={e => handleDeliveryFilterChange('employeeName', e.target.value)} />
              <Popover>
                <PopoverTrigger asChild>
                  <Button id="date" variant={"outline"} className={cn("w-full justify-start text-left font-normal", !deliveryFilters.dateRange && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {deliveryFilters.dateRange?.from ? (
                      deliveryFilters.dateRange.to ? (
                        <>{format(deliveryFilters.dateRange.from, "LLL dd, y")} - {format(deliveryFilters.dateRange.to, "LLL dd, y")}</>
                      ) : (
                        format(deliveryFilters.dateRange.from, "LLL dd, y")
                      )
                    ) : (
                      <span>Filtrar por período...</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={deliveryFilters.dateRange?.from}
                    selected={deliveryFilters.dateRange}
                    onSelect={date => handleDeliveryFilterChange('dateRange', date)}
                    numberOfMonths={2}
                  />
                </PopoverContent>
              </Popover>
              <Button variant="ghost" onClick={clearDeliveryFilters}><X className="mr-2 h-4 w-4" />Limpar Filtros</Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestDeliverySort('deliveryDate')}>
                        Data <ArrowUpDown className="ml-2 h-4 w-4" />
                    </Button>
                </TableHead>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestDeliverySort('deliveredBy')}>
                        Entregue por <ArrowUpDown className="ml-2 h-4 w-4" />
                    </Button>
                </TableHead>
                <TableHead>
                    <Button variant="ghost" onClick={() => requestDeliverySort('itemDescription')}>
                        Item <ArrowUpDown className="ml-2 h-4 w-4" />
                    </Button>
                </TableHead>
                <TableHead>Funcionário</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                  <TableRow><TableCell colSpan={5} className="text-center">Carregando histórico...</TableCell></TableRow>
              ) : paginatedDeliveries.length > 0 ? (
                paginatedDeliveries.map((delivery) => (
                  <TableRow key={delivery.id}>
                    <TableCell>{formatUTCDate(delivery.deliveryDate)}</TableCell>
                    <TableCell>{delivery.deliveredBy}</TableCell>
                    <TableCell className="font-medium">{delivery.itemDescription} ({delivery.quantity})</TableCell>
                    <TableCell>{delivery.employeeName}</TableCell>
                    <TableCell className="text-right">
                       <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                           <DropdownMenuItem asChild>
                             <Link href={`/dashboard/stock-control/delivery/${delivery.id}`}>Ver Detalhes</Link>
                           </DropdownMenuItem>
                          {userProfile === 'Administrador' && (
                            <DropdownMenuItem onClick={() => openDeliveryDeleteDialog(delivery)} className="text-destructive">
                              <Trash2 className="mr-2 h-4 w-4" /> Excluir
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    Nenhuma entrega registrada ainda.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="flex justify-end items-center gap-4">
            <span className="text-sm text-muted-foreground">
                Página {deliveryCurrentPage} de {totalDeliveryPages}
            </span>
            <Button
                variant="outline"
                onClick={() => setDeliveryCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={deliveryCurrentPage === 1}
            >
                Anterior
            </Button>
            <Button
                variant="outline"
                onClick={() => setDeliveryCurrentPage(prev => Math.min(prev + 1, totalDeliveryPages))}
                disabled={deliveryCurrentPage === totalDeliveryPages}
            >
                Próximo
            </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
            <div className="flex justify-between items-center">
                <div>
                    <CardTitle>Saídas por Categoria por Mês</CardTitle>
                    <CardDescription>Quantidade de itens entregues, agrupados por categoria e mês.</CardDescription>
                </div>
                 <div className="flex gap-2">
                    <Select value={categoryChartFilters.year} onValueChange={(v) => handleCategoryChartFilterChange('year', v)}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todo Ano</SelectItem>
                            {chartYears.map(year => <SelectItem key={year} value={year.toString()}>{year}</SelectItem>)}
                        </SelectContent>
                    </Select>
                     <Select value={categoryChartFilters.month} onValueChange={(v) => handleCategoryChartFilterChange('month', v)}>
                        <SelectTrigger className="w-28"><SelectValue placeholder="Mês" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todo Mês</SelectItem>
                            {Array.from({length: 12}, (_, i) => i + 1).map(month => <SelectItem key={month} value={month.toString()}>{ptBR.localize?.month(month - 1)}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={deliveriesByCategoryPerMonth}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{ 
                  backgroundColor: 'hsl(var(--background))', 
                  borderColor: 'hsl(var(--border))' 
                }}
              />
              <Legend wrapperStyle={{fontSize: "12px"}} />
              {categories.map((cat) => (
                  <Bar key={cat} dataKey={cat} fill={categoryColors[cat] || '#8884d8'} radius={[4, 4, 0, 0]}>
                     <LabelList position="insideTop" className="fill-white" />
                  </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      
      <AlertDialog open={isReceiptDeleteAlertOpen} onOpenChange={setIsReceiptDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. A quantidade deste recebimento será estornada do estoque do item. Você tem certeza que deseja excluir este registro?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteReceipt} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isDeliveryDeleteAlertOpen} onOpenChange={setIsDeliveryDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. A quantidade desta entrega será retornada ao estoque do item. Você tem certeza que deseja excluir este registro?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteDelivery} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

       <AlertDialog open={isItemDeleteAlertOpen} onOpenChange={setIsItemDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. Isso excluirá permanentemente o item "{deletingItem?.description}". Apenas itens sem movimentação podem ser excluídos.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

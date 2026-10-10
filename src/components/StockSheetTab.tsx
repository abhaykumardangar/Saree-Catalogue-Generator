import React, { useState, useEffect, useRef } from 'react';
import {
  FileSpreadsheet,
  Upload,
  ArrowRight,
  Check,
  AlertTriangle,
  Layers,
  Search,
  Filter,
  Trash2,
  RefreshCw,
  Info,
  ChevronRight,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import {
  readSpreadsheetFile,
  extractWorksheetData,
  processAndGroupRows,
  ExtractedStockRecord,
  ColumnMapping,
  SheetRowData
} from '../utils/excelParser';
import {
  saveExtractedRows,
  getExtractedRows,
  saveSheetMapping,
  getSheetMapping,
  clearAllStockData,
  ExtractedRowItem
} from '../storage';
import * as XLSX from 'xlsx';

type Step = 'idle' | 'sheet_select' | 'mapping' | 'review';

export const StockSheetTab: React.FC = () => {
  // Database active stock records
  const [existingRecords, setExistingRecords] = useState<ExtractedRowItem[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // File parsing flow state
  const [step, setStep] = useState<Step>('idle');
  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');

  // Selected sheet data & headers
  const [sheetData, setSheetData] = useState<SheetRowData | null>(null);

  // Column mapping state
  const [mappingMode, setMappingMode] = useState<'combined' | 'separate'>('combined');
  const [combinedCol, setCombinedCol] = useState<string>('');
  const [serialCol, setSerialCol] = useState<string>('');
  const [colourCol, setColourCol] = useState<string>('');
  const [designCol, setDesignCol] = useState<string>('');
  const [qtyCol, setQtyCol] = useState<string>('');
  const [skipZeroQty, setSkipZeroQty] = useState<boolean>(true); // Configurable toggle

  // Review records
  const [reviewRecords, setReviewRecords] = useState<ExtractedStockRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'conflicts'>('all');

  // Modals & notices
  const [showConfirmReplace, setShowConfirmReplace] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load existing stock sheet records on mount
  useEffect(() => {
    loadExistingStock();
  }, []);

  const loadExistingStock = async () => {
    setLoadingInitial(true);
    try {
      const records = await getExtractedRows();
      setExistingRecords(records);
    } catch (err) {
      console.error('Failed to load active stock records:', err);
    } finally {
      setLoadingInitial(false);
    }
  };

  // Handle file selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so same file can be re-uploaded if needed
    e.target.value = '';

    setFileName(file.name);
    setErrorNotice(null);

    try {
      const parsed = await readSpreadsheetFile(file);
      setWorkbook(parsed.workbook);
      setSheetNames(parsed.sheetNames);

      if (parsed.sheetNames.length === 1) {
        // Automatically select the single sheet
        const singleSheet = parsed.sheetNames[0];
        setSelectedSheet(singleSheet);
        await initSheetMapping(parsed.workbook, singleSheet);
      } else {
        // Multiple sheets: let user choose sheet
        setStep('sheet_select');
      }
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Failed to read spreadsheet file');
    }
  };

  // Initialize sheet data & load remembered mapping
  const initSheetMapping = async (wb: XLSX.WorkBook, sheetName: string) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;

    const data = extractWorksheetData(ws, sheetName);
    setSheetData(data);

    // Try to restore saved mapping for this sheet name
    const remembered = await getSheetMapping(sheetName);

    if (remembered) {
      if (remembered.combinedCol && data.headers.includes(remembered.combinedCol)) {
        setMappingMode('combined');
        setCombinedCol(remembered.combinedCol);
      } else if (remembered.serialCol && remembered.colourCol) {
        setMappingMode('separate');
        setSerialCol(remembered.serialCol);
        setColourCol(remembered.colourCol);
      }
      if (remembered.designCol && data.headers.includes(remembered.designCol)) {
        setDesignCol(remembered.designCol);
      }
      if (remembered.pcsCols && remembered.pcsCols.length > 0 && data.headers.includes(remembered.pcsCols[0])) {
        setQtyCol(remembered.pcsCols[0]);
      }
    } else {
      // Auto-suggest likely columns based on known inventory layouts
      // VREPORT: MAIN SCREEN (combined), D. NAME (design), PEND PCS (quantity)
      // Sheet1/2: D NO (combined), D NAME (design), STC/DIAM/KHOLA (quantity)
      const lowerHeaders = data.headers.map((h) => h.toLowerCase());

      // 1. Combined column
      const combinedIdx = lowerHeaders.findIndex((h) =>
        h.includes('main screen') || h.includes('d no') || h.includes('d. no') || h.includes('item')
      );
      if (combinedIdx !== -1) {
        setMappingMode('combined');
        setCombinedCol(data.headers[combinedIdx]);
      } else {
        setCombinedCol(data.headers[0] || '');
      }

      // 2. Design column
      const designIdx = lowerHeaders.findIndex((h) =>
        h.includes('d. name') || h.includes('d name') || h.includes('design')
      );
      if (designIdx !== -1) {
        setDesignCol(data.headers[designIdx]);
      } else {
        setDesignCol('');
      }

      // 3. Quantity column:
      // Requirement: "For VREPORT, do not automatically choose a quantity column until its business meaning is confirmed. The user must map the appropriate quantity column."
      if (sheetName.toUpperCase().includes('VREPORT')) {
        setQtyCol(''); // Leave unmapped for user selection
      } else {
        const qtyIdx = lowerHeaders.findIndex((h) =>
          h.includes('pend pcs') || h.includes('stc') || h.includes('diam') || h.includes('khola') || h.includes('qty') || h.includes('pcs')
        );
        if (qtyIdx !== -1) {
          setQtyCol(data.headers[qtyIdx]);
        } else {
          setQtyCol('');
        }
      }
    }

    setStep('mapping');
  };

  const handleSelectWorksheet = async (sheetName: string) => {
    if (!workbook) return;
    setSelectedSheet(sheetName);
    await initSheetMapping(workbook, sheetName);
  };

  // Run grouping and transition to review
  const handleProcessSheet = () => {
    if (!sheetData) return;

    if (mappingMode === 'combined' && !combinedCol) {
      setErrorNotice('Please select the Serial + Colour column');
      return;
    }
    if (mappingMode === 'separate' && (!serialCol || !colourCol)) {
      setErrorNotice('Please select both Serial and Colour columns');
      return;
    }
    if (!qtyCol) {
      setErrorNotice('Please select a Quantity (Pcs) column');
      return;
    }

    const mapping: ColumnMapping = {
      mode: mappingMode,
      combinedCol: mappingMode === 'combined' ? combinedCol : undefined,
      serialCol: mappingMode === 'separate' ? serialCol : undefined,
      colourCol: mappingMode === 'separate' ? colourCol : undefined,
      designCol: designCol || undefined,
      qtyCol,
    };

    const grouped = processAndGroupRows(sheetData.rows, mapping, skipZeroQty);
    setReviewRecords(grouped);
    setErrorNotice(null);
    setStep('review');
  };

  // Update a record in the review table
  const handleUpdateRecord = (id: string, field: 'serial' | 'colour' | 'design' | 'pcs', val: string | number) => {
    setReviewRecords((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const updated = { ...r, [field]: val };
        // Re-check validity
        const errs: string[] = [];
        if (!String(updated.serial).trim()) errs.push('Missing serial number');
        if (!String(updated.colour).trim()) errs.push('Missing colour name');
        if (isNaN(Number(updated.pcs))) errs.push('Invalid quantity');
        return {
          ...updated,
          validationErrors: errs.length > 0 ? errs : undefined,
          isValid: errs.length === 0,
        };
      })
    );
  };

  // Resolve conflict by picking a design
  const handlePickDesign = (recordId: string, chosenDesign: string) => {
    setReviewRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        return {
          ...r,
          design: chosenDesign,
          hasConflict: false,
          conflictDesigns: undefined,
          validationErrors: r.validationErrors?.filter((e) => !e.includes('Conflicting')),
        };
      })
    );
  };

  // Delete row from review
  const handleDeleteRecord = (id: string) => {
    setReviewRecords((prev) => prev.filter((r) => r.id !== id));
  };

  // Save reviewed records to Supabase
  const handleSaveActiveSheet = async () => {
    setSaving(true);
    setErrorNotice(null);

    try {
      // 1. Remember column mapping for this sheet name
      await saveSheetMapping(selectedSheet, {
        mode: mappingMode,
        combinedCol,
        serialCol,
        colourCol,
        designCol,
        pcsCols: qtyCol ? [qtyCol] : [],
      });

      // 2. Rule: ONE ACTIVE STOCK SHEET
      // Clears previous extracted rows and catalogue cards, preserves image library
      await clearAllStockData();

      // 3. Save new rows to Supabase
      const payload: Omit<ExtractedRowItem, 'ownerId'>[] = reviewRecords.map((r) => ({
        id: r.id,
        serial: r.serial.trim(),
        colour: r.colour.trim(),
        design: r.design ? r.design.trim() : null,
        pcs: String(r.pcs),
      }));

      await saveExtractedRows(payload);

      setSaveSuccessNotice(`Successfully saved ${payload.length} stock items!`);
      setTimeout(() => setSaveSuccessNotice(null), 3500);

      // Reload active records and return to idle view
      await loadExistingStock();
      setStep('idle');
      setReviewRecords([]);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Failed to save stock sheet');
    } finally {
      setSaving(false);
    }
  };

  // Stats calculation
  const totalItems = reviewRecords.length;
  const totalPieces = reviewRecords.reduce((acc, r) => acc + (Number(r.pcs) || 0), 0);
  const conflictCount = reviewRecords.filter((r) => r.hasConflict || (r.validationErrors && r.validationErrors.length > 0)).length;

  const filteredReviewRecords = reviewRecords.filter((r) => {
    const matchesSearch =
      r.serial.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.colour.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.design && r.design.toLowerCase().includes(searchQuery.toLowerCase()));

    if (filterMode === 'conflicts') {
      return matchesSearch && (r.hasConflict || (r.validationErrors && r.validationErrors.length > 0));
    }
    return matchesSearch;
  });

  return (
    <div className="flex-1 flex flex-col p-4 max-w-lg mx-auto w-full">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".xlsx, .xls, .csv"
        className="hidden"
      />

      {/* Global Notifications */}
      {saveSuccessNotice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{saveSuccessNotice}</span>
        </div>
      )}
      {errorNotice && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <XCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorNotice}</span>
          </div>
          <button onClick={() => setErrorNotice(null)} className="text-rose-400 hover:text-white text-xs">
            ✕
          </button>
        </div>
      )}

      {/* ================= STEP 1: IDLE / ACTIVE STOCK SHEET VIEW ================= */}
      {step === 'idle' && (
        <div className="flex-1 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Stock Sheet</h2>
              <p className="text-[11px] text-neutral-400">
                Excel (.xlsx, .xls) and CSV inventory imports
              </p>
            </div>

            <button
              onClick={() => {
                if (existingRecords.length > 0) {
                  setShowConfirmReplace(true);
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{existingRecords.length > 0 ? 'Replace Sheet' : 'Upload Sheet'}</span>
            </button>
          </div>

          {loadingInitial ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-neutral-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-400 mb-2" />
              <span>Checking active stock sheet...</span>
            </div>
          ) : existingRecords.length === 0 ? (
            /* Empty state */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border-2 border-dashed border-neutral-800 rounded-3xl bg-neutral-900/40 my-6">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-3">
                <FileSpreadsheet className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-white">No active stock sheet</h3>
              <p className="text-xs text-neutral-400 mt-1 max-w-[260px] leading-relaxed">
                Upload your inventory spreadsheet (VREPORT, Sheet1, Sheet2, or CSV) to extract and sum available sarees.
              </p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-2 active:scale-95 transition-all shadow-lg shadow-indigo-600/30"
              >
                <Upload className="w-4 h-4" />
                <span>Choose Excel / CSV File</span>
              </button>
            </div>
          ) : (
            /* Active sheet summary and item preview */
            <div className="space-y-3">
              {/* Active sheet badge bar */}
              <div className="p-3.5 bg-neutral-900/90 rounded-2xl border border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-xs font-bold text-white">Active Stock Sheet</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                    In Database
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
                    <p className="text-[10px] text-neutral-400 font-medium">Unique Saree Items</p>
                    <p className="text-base font-bold text-white mt-0.5">{existingRecords.length}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
                    <p className="text-[10px] text-neutral-400 font-medium">Total Quantity (Pcs)</p>
                    <p className="text-base font-bold text-indigo-400 mt-0.5">
                      {existingRecords.reduce((acc, r) => acc + (parseFloat(r.pcs || '0') || 0), 0)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Records list preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-neutral-300">Saved Stock Items</span>
                  <span className="text-[10px] text-neutral-500">One active sheet active</span>
                </div>

                <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-0.5">
                  {existingRecords.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800/80 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono font-bold text-indigo-300 min-w-[50px]">
                          {item.serial || '—'}
                        </span>
                        <div className="min-w-0">
                          <span className="font-semibold text-white truncate block">
                            {item.colour || '—'}
                          </span>
                          {item.design && (
                            <span className="text-[10px] text-neutral-400 truncate block">
                              {item.design}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="px-2 py-0.5 rounded-lg bg-neutral-800 font-mono text-[11px] font-bold text-white">
                          {item.pcs || 0} pcs
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= STEP 2: MULTI-SHEET SELECTOR ================= */}
      {step === 'sheet_select' && (
        <div className="flex-1 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Select Worksheet</h2>
              <p className="text-[11px] text-neutral-400 truncate max-w-[260px]">{fileName}</p>
            </div>
            <button
              onClick={() => setStep('idle')}
              className="text-xs text-neutral-400 hover:text-white"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-neutral-300">
            This Excel workbook contains multiple sheets. Choose the worksheet you want to import:
          </p>

          <div className="space-y-2">
            {sheetNames.map((name) => (
              <button
                key={name}
                onClick={() => handleSelectWorksheet(name)}
                className="w-full p-3.5 rounded-2xl bg-neutral-900 hover:bg-neutral-800 active:scale-[0.98] border border-neutral-800 hover:border-indigo-500/50 flex items-center justify-between text-left transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-400 flex items-center justify-center font-bold text-xs">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-white block">{name}</span>
                    <span className="text-[10px] text-neutral-400">
                      {name.toUpperCase().includes('VREPORT') ? 'Layout: MAIN SCREEN, PEND PCS' : 'Layout: D NO, STC / DIAM / KHOLA'}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================= STEP 3: COLUMN MAPPING SCREEN ================= */}
      {step === 'mapping' && sheetData && (
        <div className="flex-1 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Map Columns</h2>
              <p className="text-[11px] text-neutral-400">
                Worksheet: <span className="text-indigo-400 font-semibold">{selectedSheet}</span> ({sheetData.totalRows} rows)
              </p>
            </div>
            <button
              onClick={() => (sheetNames.length > 1 ? setStep('sheet_select') : setStep('idle'))}
              className="text-xs text-neutral-400 hover:text-white"
            >
              Back
            </button>
          </div>

          {/* Mode Selector Toggle */}
          <div className="p-1 rounded-xl bg-neutral-900 border border-neutral-800 grid grid-cols-2 gap-1 text-xs">
            <button
              type="button"
              onClick={() => setMappingMode('combined')}
              className={`py-2 px-2.5 rounded-lg font-medium transition-all ${
                mappingMode === 'combined'
                  ? 'bg-indigo-600 text-white font-bold shadow'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Combined (1807 MARUN)
            </button>
            <button
              type="button"
              onClick={() => setMappingMode('separate')}
              className={`py-2 px-2.5 rounded-lg font-medium transition-all ${
                mappingMode === 'separate'
                  ? 'bg-indigo-600 text-white font-bold shadow'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Separate Columns
            </button>
          </div>

          {/* Column dropdowns form */}
          <div className="space-y-3.5 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800/80">
            {mappingMode === 'combined' ? (
              <div>
                <label className="block text-[11px] font-semibold text-neutral-300 uppercase tracking-wider mb-1">
                  Serial + Colour Column <span className="text-rose-400">*</span>
                </label>
                <p className="text-[10px] text-neutral-500 mb-1.5">
                  Values like <code className="text-indigo-300">1807 MARUN</code>, <code className="text-indigo-300">5719 C GREEN</code> (split at first space)
                </p>
                <select
                  value={combinedCol}
                  onChange={(e) => setCombinedCol(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                >
                  <option value="">-- Select Column --</option>
                  {sheetData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 uppercase tracking-wider mb-1">
                    Serial Column <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={serialCol}
                    onChange={(e) => setSerialCol(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Select --</option>
                    {sheetData.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 uppercase tracking-wider mb-1">
                    Colour Column <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={colourCol}
                    onChange={(e) => setColourCol(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Select --</option>
                    {sheetData.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Design column (optional) */}
            <div>
              <label className="block text-[11px] font-semibold text-neutral-300 uppercase tracking-wider mb-1">
                Design Column <span className="text-neutral-500 font-normal">(Optional)</span>
              </label>
              <select
                value={designCol}
                onChange={(e) => setDesignCol(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- None / Not in sheet --</option>
                {sheetData.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            {/* Quantity column */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-neutral-300 uppercase tracking-wider">
                  Quantity (Pcs) Column <span className="text-rose-400">*</span>
                </label>
                {selectedSheet.toUpperCase().includes('VREPORT') && (
                  <span className="text-[10px] text-amber-400 flex items-center gap-1">
                    <Info className="w-3 h-3" /> Select quantity column
                  </span>
                )}
              </div>
              <select
                value={qtyCol}
                onChange={(e) => setQtyCol(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- Select Quantity Column --</option>
                {sheetData.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            {/* Skip zero-quantity rows toggle */}
            <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-white">Skip zero-quantity rows</p>
                <p className="text-[10px] text-neutral-400">Exclude items with 0 available pieces</p>
              </div>
              <button
                type="button"
                onClick={() => setSkipZeroQty(!skipZeroQty)}
                className={`w-11 h-6 rounded-full transition-colors relative flex items-center px-0.5 ${
                  skipZeroQty ? 'bg-indigo-600' : 'bg-neutral-800'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    skipZeroQty ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <button
            onClick={handleProcessSheet}
            className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all"
          >
            <span>Process & Review Rows</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================= STEP 4: EDITABLE REVIEW TABLE ================= */}
      {step === 'review' && (
        <div className="flex-1 flex flex-col space-y-3">
          {/* Top header & summary cards */}
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Review Stock Data</h2>
              <p className="text-[11px] text-neutral-400">
                Verify and edit grouped records before saving
              </p>
            </div>
            <button
              onClick={() => setStep('mapping')}
              className="text-xs text-neutral-400 hover:text-white"
            >
              Re-map
            </button>
          </div>

          {/* Stats Badges */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800">
              <span className="text-[10px] text-neutral-400 block">Total Items</span>
              <span className="text-sm font-bold text-white">{totalItems}</span>
            </div>
            <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800">
              <span className="text-[10px] text-neutral-400 block">Total Pieces</span>
              <span className="text-sm font-bold text-indigo-400">{totalPieces}</span>
            </div>
            <div className={`p-2 rounded-xl border ${
              conflictCount > 0 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-neutral-900 border-neutral-800'
            }`}>
              <span className="text-[10px] text-neutral-400 block">Conflicts</span>
              <span className={`text-sm font-bold ${conflictCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {conflictCount}
              </span>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search serial, colour or design..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            {conflictCount > 0 && (
              <button
                onClick={() => setFilterMode(filterMode === 'all' ? 'conflicts' : 'all')}
                className={`h-9 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  filterMode === 'conflicts'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-neutral-900 text-neutral-300 border-neutral-800'
                }`}
              >
                <Filter className="w-3 h-3" />
                <span>Conflicts ({conflictCount})</span>
              </button>
            )}
          </div>

          {/* Records Table / Cards */}
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
            {filteredReviewRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">
                No matching records found.
              </div>
            ) : (
              filteredReviewRecords.map((r) => (
                <div
                  key={r.id}
                  className={`p-3 rounded-2xl border transition-all ${
                    r.hasConflict
                      ? 'bg-amber-950/20 border-amber-500/40'
                      : !r.isValid
                      ? 'bg-rose-950/20 border-rose-500/40'
                      : 'bg-neutral-900/80 border-neutral-800'
                  }`}
                >
                  {/* Conflict / Error Banner */}
                  {r.hasConflict && r.conflictDesigns && (
                    <div className="mb-2.5 p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300">
                      <div className="flex items-center gap-1.5 font-bold mb-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                        <span>Design Name Conflict:</span>
                      </div>
                      <p className="text-[10px] text-neutral-300 mb-1.5">
                        Duplicate rows had differing design names. Tap to select:
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {r.conflictDesigns.map((d) => (
                          <button
                            key={d}
                            onClick={() => handlePickDesign(r.id, d)}
                            className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-[10px] font-bold active:scale-95"
                          >
                            Use "{d}"
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Input fields */}
                  <div className="grid grid-cols-12 gap-2 items-center">
                    {/* Serial Input */}
                    <div className="col-span-3">
                      <label className="text-[9px] text-neutral-500 uppercase font-semibold block mb-0.5">
                        Serial
                      </label>
                      <input
                        type="text"
                        value={r.serial}
                        onChange={(e) => handleUpdateRecord(r.id, 'serial', e.target.value)}
                        className="w-full h-8 px-2 rounded-lg bg-neutral-950 border border-neutral-700 font-mono text-xs font-bold text-indigo-300 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* Colour Input */}
                    <div className="col-span-4">
                      <label className="text-[9px] text-neutral-500 uppercase font-semibold block mb-0.5">
                        Colour
                      </label>
                      <input
                        type="text"
                        value={r.colour}
                        onChange={(e) => handleUpdateRecord(r.id, 'colour', e.target.value)}
                        className="w-full h-8 px-2 rounded-lg bg-neutral-950 border border-neutral-700 text-xs font-medium text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* Quantity Input */}
                    <div className="col-span-2">
                      <label className="text-[9px] text-neutral-500 uppercase font-semibold block mb-0.5">
                        Pcs
                      </label>
                      <input
                        type="number"
                        value={r.pcs}
                        onChange={(e) => handleUpdateRecord(r.id, 'pcs', e.target.value)}
                        className="w-full h-8 px-1.5 rounded-lg bg-neutral-950 border border-neutral-700 font-mono text-xs font-bold text-center text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* Delete button */}
                    <div className="col-span-3 flex justify-end items-end h-full pt-4">
                      <button
                        onClick={() => handleDeleteRecord(r.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-neutral-500 hover:text-rose-400 active:scale-90 transition-colors"
                        title="Delete item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Design field */}
                  <div className="mt-2">
                    <label className="text-[9px] text-neutral-500 uppercase font-semibold block mb-0.5">
                      Design Name
                    </label>
                    <input
                      type="text"
                      value={r.design || ''}
                      onChange={(e) => handleUpdateRecord(r.id, 'design', e.target.value)}
                      placeholder="Optional design name"
                      className="w-full h-7 px-2 rounded-lg bg-neutral-950/70 border border-neutral-800 text-[11px] text-neutral-300 placeholder-neutral-600 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bottom Save Action Button */}
          <div className="pt-2">
            <button
              onClick={handleSaveActiveSheet}
              disabled={saving || reviewRecords.length === 0}
              className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving Stock Sheet to Database...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Save {reviewRecords.length} Items to Active Stock Sheet</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ================= ONE ACTIVE STOCK SHEET CONFIRMATION MODAL ================= */}
      {showConfirmReplace && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-white">Replace Active Stock Sheet?</h3>
              <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
                An active stock sheet with <strong className="text-white">{existingRecords.length} items</strong> already exists.
              </p>
              <div className="mt-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-400 leading-relaxed">
                <span className="text-emerald-400 font-semibold block mb-0.5">✓ Safe:</span>
                Your Saree Image Library photos will <strong className="text-white">NOT</strong> be deleted.
                Only previous extracted stock rows will be replaced by the new sheet.
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => setShowConfirmReplace(false)}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold transition-all"
              >
                Keep Existing
              </button>
              <button
                onClick={() => {
                  setShowConfirmReplace(false);
                  fileInputRef.current?.click();
                }}
                className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30"
              >
                Replace Sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

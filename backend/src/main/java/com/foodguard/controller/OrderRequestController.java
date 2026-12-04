package com.foodguard.controller;

import com.foodguard.entity.Inventory;
import com.foodguard.entity.OrderRequest;
import com.foodguard.service.OrderExplainService;
import com.foodguard.service.OrderRequestService;
import com.foodguard.security.StoreAccessGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/orders")
@RequiredArgsConstructor
public class OrderRequestController {

    private final OrderRequestService orderRequestService;
    private final OrderExplainService orderExplainService;
    private final StoreAccessGuard guard;

    @PostMapping
    public ResponseEntity<OrderRequest> create(@RequestBody Map<String, Object> body) {
        Long storeId = Long.parseLong(body.get("storeId").toString());
        guard.assertCanAccessStore(storeId);
        double quantity = Double.parseDouble(body.get("quantity").toString());
        // ingredientId 대신 이름·단위로 보내면 식자재가 없을 때 자동 등록한다
        if (body.get("ingredientId") == null) {
            return ResponseEntity.ok(orderRequestService.createByName(storeId,
                    body.get("ingredientName") == null ? null : body.get("ingredientName").toString(),
                    body.get("unit") == null ? null : body.get("unit").toString(), quantity));
        }
        return ResponseEntity.ok(orderRequestService.create(
                storeId, Long.parseLong(body.get("ingredientId").toString()), quantity));
    }

    @GetMapping("/admin/all")
    public ResponseEntity<List<OrderRequest>> getAll() {
        return ResponseEntity.ok(orderRequestService.getAll());
    }

    @GetMapping("/{storeId}")
    public ResponseEntity<List<OrderRequest>> getByStore(@PathVariable Long storeId) {
        guard.assertCanAccessStore(storeId);
        return ResponseEntity.ok(orderRequestService.getByStore(storeId));
    }

    // 1단계: 본사 발송 검수 완료 (body: {expiryDate: "yyyy-MM-dd"})
    @PostMapping("/{id}/hq-send")
    public ResponseEntity<Map<String, Object>> hqSend(@PathVariable Long id,
                                                       @RequestBody(required = false) Map<String, Object> body) {
        String expiryDateStr = body != null ? (String) body.get("expiryDate") : null;
        LocalDate expiryDate = (expiryDateStr != null && !expiryDateStr.isBlank())
                ? LocalDate.parse(expiryDateStr) : null;
        return ResponseEntity.ok(orderRequestService.hqSend(id, expiryDate));
    }

    // QR 스캔 검수 처리 — 앱 내 스캔 (Base64 JSON)
    @PostMapping("/scan")
    public ResponseEntity<Map<String, Object>> scan(@RequestBody Map<String, Object> body) {
        String qrData = (String) body.get("qrData");
        return ResponseEntity.ok(orderRequestService.processQrScan(qrData));
    }

    // 배달기사 전용 QR 스캔 — HQ_SENT→DRIVER_RECEIVED만 처리 (중복 스캔 안전)
    @GetMapping("/driver-scan")
    public ResponseEntity<Map<String, Object>> driverScan(@RequestParam String token) {
        return ResponseEntity.ok(orderRequestService.driverQrScan(token));
    }

    // 가맹점주 전용 QR 스캔 — DRIVER_RECEIVED→DONE+재고
    @GetMapping("/owner-scan")
    public ResponseEntity<?> ownerScan(@RequestParam String token) {
        try {
            return ResponseEntity.ok(orderRequestService.ownerQrScan(token));
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 2단계: 배달기사 수령 확인
    @PostMapping("/{id}/driver-receive")
    public ResponseEntity<OrderRequest> driverReceive(@PathVariable Long id) {
        return ResponseEntity.ok(orderRequestService.driverReceive(id));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<OrderRequest> updateStatus(@PathVariable Long id,
                                                     @RequestBody Map<String, Object> body) {
        guard.assertCanAccessOrder(id);
        String status = body.get("status").toString();
        // 상태 변경은 본사가 한다. 점주는 배달기사가 넘긴 발주를 검수 완료(DONE)하는 것만 할 수 있다 (발주 화면의 '검수' 버튼)
        if (!guard.currentUser().isHqAdmin()) {
            return ResponseEntity.ok(orderRequestService.ownerInspect(id, status));
        }
        return ResponseEntity.ok(orderRequestService.updateStatus(id, status));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<String> cancel(@PathVariable Long id) {
        guard.assertCanAccessOrder(id);
        return ResponseEntity.ok(orderRequestService.cancel(id));
    }

    @PostMapping("/init-inventory/{storeId}")
    public ResponseEntity<List<Inventory>> initInventory(@PathVariable Long storeId) {
        guard.assertCanAccessStore(storeId);
        return ResponseEntity.ok(orderRequestService.initInventoryFromOrders(storeId));
    }

    @GetMapping("/recommend/{storeId}")
    public ResponseEntity<List<Map<String, Object>>> recommend(@PathVariable Long storeId) {
        guard.assertCanAccessStore(storeId);
        return ResponseEntity.ok(orderRequestService.recommend(storeId));
    }

    // 추천 발주량 + AI(claude CLI) 근거 설명. 10~20초 걸린다
    @PostMapping("/recommend/{storeId}/explain")
    public ResponseEntity<Map<String, Object>> explainRecommend(@PathVariable Long storeId) {
        return ResponseEntity.ok(orderExplainService.explain(storeId));
    }

    @PostMapping("/auto/{storeId}")
    public ResponseEntity<List<Long>> autoOrder(@PathVariable Long storeId) {
        return ResponseEntity.ok(orderRequestService.autoOrder(storeId));
    }

    // 결제 완료 후 호출 — 부족 식자재를 AI 예측 기반으로 발주에 자동 추가
    @PostMapping("/reorder-after-sale/{storeId}")
    public ResponseEntity<List<OrderRequest>> reorderAfterSale(@PathVariable Long storeId) {
        guard.assertCanAccessStore(storeId);
        return ResponseEntity.ok(orderRequestService.reorderAfterSale(storeId));
    }
}
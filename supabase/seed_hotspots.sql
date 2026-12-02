-- Seed 18 Hotspots nội khu Làng Đại học ĐHQG-HCM (SRS Mục 3.2)
-- Tọa độ GPS tham khảo tại khu vực Linh Trung (Thủ Đức) / Đông Hòa (Dĩ An)

insert into public.hotspots (id, name, zone_group, lat, lng) values
  (1, 'Cổng chính KTX Khu B (Trạm xe buýt)', 'KTX Khu B', 10.88235, 106.78245),
  (2, 'Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)', 'KTX Khu B', 10.88420, 106.78010),
  (3, 'Cổng chính KTX Khu A (Đường Tạ Quang Bửu)', 'KTX Khu A', 10.87815, 106.80650),
  (4, 'Cụm Khu A Mở Rộng (Cổng AH / AG)', 'KTX Khu A', 10.87640, 106.80910),
  (5, 'ĐH Bách Khoa (BK) - Cổng chính / Nhà xe', 'Trường Thành viên ĐHQG', 10.88055, 106.80540),
  (6, 'ĐH Khoa học Tự nhiên (HCMUS) - Giảng đường E/F', 'Trường Thành viên ĐHQG', 10.87580, 106.79920),
  (7, 'ĐH Công nghệ Thông tin (UIT) - Cổng chính', 'Trường Thành viên ĐHQG', 10.87005, 106.80305),
  (8, 'ĐH KHXH & Nhân văn (USSH) - Cổng chính / Cổng phụ', 'Trường Thành viên ĐHQG', 10.87260, 106.80170),
  (9, 'ĐH Quốc tế (IU) - Nhà xe sinh viên', 'Trường Thành viên ĐHQG', 10.87755, 106.80165),
  (10, 'ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A', 'Trường Thành viên ĐHQG', 10.87075, 106.77820),
  (11, 'ĐH Khoa học Sức khỏe (UHS) - Khu hành chính / Khoa Y', 'Trường Thành viên ĐHQG', 10.87910, 106.79550),
  (12, 'Trung tâm GDQP & AN (Khu Quân sự) - Cổng chính', 'Khu Quân sự & Học tập chung', 10.88190, 106.79020),
  (13, 'Nhà Văn hóa Sinh viên ĐHQG - Sảnh chính / Bãi giữ xe', 'Khu Quân sự & Học tập chung', 10.87520, 106.80070),
  (14, 'Thư viện Trung tâm ĐHQG - Cổng chính', 'Khu Quân sự & Học tập chung', 10.87710, 106.79880),
  (15, 'Trung tâm Khởi nghiệp & ĐMST (IEC) / Nhà điều hành ĐHQG', 'Khu Quân sự & Học tập chung', 10.87845, 106.79710),
  (16, 'Chợ đêm Làng Đại học / Quảng trường Sáng tạo', 'Tiện ích & Trung chuyển nội khu', 10.87680, 106.80320),
  (17, 'Khu vực Công viên ĐHQG / Ngã tư Hồ Đá', 'Tiện ích & Trung chuyển nội khu', 10.87940, 106.80210),
  (18, 'Trạm xe buýt nội khu Làng Đại học (Trục chính)', 'Tiện ích & Trung chuyển nội khu', 10.87490, 106.79640)
on conflict (id) do update set
  name = excluded.name,
  zone_group = excluded.zone_group,
  lat = excluded.lat,
  lng = excluded.lng;

-- Gợi ý giá xăng tham khảo theo một số cặp tuyến phổ biến (FR-03.3)
insert into public.route_suggestions (origin_hotspot_id, dest_hotspot_id, suggested_fee_min, suggested_fee_max) values
  (1, 12, 5000, 8000),
  (1, 13, 7000, 10000),
  (1, 7, 7000, 10000),
  (1, 5, 7000, 10000),
  (1, 10, 10000, 15000),
  (3, 5, 5000, 8000),
  (3, 7, 5000, 8000),
  (3, 10, 10000, 15000)
on conflict (origin_hotspot_id, dest_hotspot_id) do update set
  suggested_fee_min = excluded.suggested_fee_min,
  suggested_fee_max = excluded.suggested_fee_max;
